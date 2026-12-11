package com.salva.project.backend.api;

import java.time.Instant;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.salva.project.backend.api.dto.MePayload;
import com.salva.project.backend.api.dto.RolePayload;
import com.salva.project.backend.api.dto.UserPayload;
import com.salva.project.backend.domain.AppRole;
import com.salva.project.backend.domain.AppUser;
import com.salva.project.backend.domain.Permission;
import com.salva.project.backend.domain.Person;
import com.salva.project.backend.repository.AppRoleRepository;
import com.salva.project.backend.repository.AppUserRepository;
import com.salva.project.backend.repository.PersonRepository;
import com.salva.project.backend.repository.SessionTokenRepository;

/**
 * Users, roles and permissions.
 *
 * - A user's permissions are their role's, adjusted by per-user exceptions.
 * - The Admin role (systemRole) always has every permission.
 * - Emails in app.admin.emails are always Admin (safety net: nobody can lock the owner out).
 * - Each user is linked to the person in the directory with the same email; one is created if missing.
 */
@Service
public class AccessService implements ApplicationRunner {

	private static final Logger log = LoggerFactory.getLogger(AccessService.class);
	static final String AUTO_PERSON_NOTE = "Criada automaticamente a partir do login.";

	private final AppUserRepository userRepo;
	private final AppRoleRepository roleRepo;
	private final PersonRepository personRepo;
	private final SessionTokenRepository sessionRepo;

	@Value("${app.admin.emails:}")
	private String adminEmailsConfig;

	public AccessService(AppUserRepository userRepo, AppRoleRepository roleRepo, PersonRepository personRepo,
			SessionTokenRepository sessionRepo) {
		this.userRepo = userRepo;
		this.roleRepo = roleRepo;
		this.personRepo = personRepo;
		this.sessionRepo = sessionRepo;
	}

	/**
	 * On startup: server admins get an Admin account. People are linked only when a login is
	 * created or approved, never here: a person someone deleted on purpose must stay deleted.
	 */
	@Override
	@Transactional
	public void run(ApplicationArguments args) {
		for (String email : serverAdminEmails()) {
			AppUser user = userRepo.findByEmailIgnoreCase(email).orElseGet(() -> newUser(email));
			roleRepo.findFirstBySystemRoleTrue().ifPresent(user::setRole);
			user.setActive(true);
			userRepo.save(user);
		}
		log.info("Access: {} user account(s), {} role(s)", userRepo.count(), roleRepo.count());
	}

	/* ------------------------------------------------------------ checks */

	public boolean isServerAdmin(String email) {
		return email != null && serverAdminEmails().contains(email.trim().toLowerCase(Locale.ROOT));
	}

	/** Effective permissions, or empty when the account is missing or deactivated. */
	@Transactional(readOnly = true)
	public Optional<Set<Permission>> permissionsFor(String email) {
		if (isServerAdmin(email)) {
			return Optional.of(EnumSet.allOf(Permission.class));
		}
		return userRepo.findByEmailIgnoreCase(email)
			.filter(AppUser::isActive)
			.map(AccessService::effective);
	}

	@Transactional(readOnly = true)
	public MePayload me(String email) {
		Set<Permission> permissions = permissionsFor(email).orElse(EnumSet.noneOf(Permission.class));
		Optional<AppUser> user = userRepo.findByEmailIgnoreCase(email);
		Optional<Person> person = personFor(email);
		return new MePayload(
			true,
			email,
			permissions.containsAll(EnumSet.allOf(Permission.class)),
			isServerAdmin(email) ? "Admin" : user.map(u -> u.getRole().getName()).orElse(null),
			person.map(Person::getId).orElse(null),
			person.map(Person::getName).orElse(null),
			sorted(permissions)
		);
	}

	/** Known, active accounts get their login code straight away; others wait for approval. */
	@Transactional(readOnly = true)
	public boolean canLogInWithoutApproval(String email) {
		return isServerAdmin(email) || userRepo.findByEmailIgnoreCase(email).map(AppUser::isActive).orElse(false);
	}

	/** An access request was approved: create (or reactivate) the account and link a person. */
	@Transactional
	public void onApproved(String email) {
		String normalized = email.trim().toLowerCase(Locale.ROOT);
		AppUser user = userRepo.findByEmailIgnoreCase(normalized).orElseGet(() -> newUser(normalized));
		user.setActive(true);
		userRepo.save(user);
		ensurePerson(normalized);
	}

	@Transactional
	public void recordLogin(String email) {
		userRepo.findByEmailIgnoreCase(email).ifPresent(user -> {
			user.setLastLoginAt(Instant.now());
			userRepo.save(user);
		});
	}

	/* ------------------------------------------------------------ users */

	@Transactional(readOnly = true)
	public List<UserPayload> users() {
		return userRepo.findAllOrdered().stream().map(this::toPayload).toList();
	}

	@Transactional
	public UserPayload updateUser(Long id, UserPayload payload) {
		AppUser user = user(id);
		boolean serverAdmin = isServerAdmin(user.getEmail());
		if (serverAdmin && (Boolean.FALSE.equals(payload.active())
			|| (payload.roleId() != null && !payload.roleId().equals(user.getRole().getId())))) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
				user.getEmail() + " é administrador definido nas configurações do servidor e não pode ser alterado aqui.");
		}
		if (payload.roleId() != null) {
			user.setRole(role(payload.roleId()));
		}
		Map<Permission, Boolean> overrides = new EnumMap<>(Permission.class);
		if (payload.overrides() != null && !user.getRole().isSystemRole()) {
			// keep only real exceptions: entries equal to the role are dropped
			payload.overrides().forEach((permission, granted) -> {
				if (permission != null && granted != null && granted != user.getRole().getPermissions().contains(permission)) {
					overrides.put(permission, granted);
				}
			});
		}
		user.setOverrides(overrides);
		boolean wasActive = user.isActive();
		if (payload.active() != null) {
			user.setActive(payload.active());
		}
		userRepo.save(user);
		if (wasActive && !user.isActive()) {
			sessionRepo.deleteAllForEmail(user.getEmail());
		}
		return toPayload(user);
	}

	/**
	 * Links the account to an existing person by giving that person the account's email.
	 * Whoever had the email loses it; an automatically created placeholder with no history is removed.
	 */
	@Transactional
	public UserPayload linkPerson(Long userId, Long personId) {
		AppUser user = user(userId);
		Person person = personRepo.findById(personId)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Pessoa não encontrada: " + personId));
		for (Person other : personRepo.findByEmailIgnoreCase(user.getEmail())) {
			if (other.getId().equals(person.getId())) {
				continue;
			}
			boolean placeholder = AUTO_PERSON_NOTE.equals(other.getNotes())
				&& personRepo.countAsRequester(other.getId()) + personRepo.countAsTeamMember(other.getId()) == 0;
			if (placeholder) {
				personRepo.delete(other);
			} else {
				other.setEmail(null);
				personRepo.save(other);
			}
		}
		personRepo.flush();
		person.setEmail(user.getEmail());
		personRepo.save(person);
		return toPayload(user);
	}

	/* ------------------------------------------------------------ roles */

	@Transactional(readOnly = true)
	public List<RolePayload> roles() {
		return roleRepo.findAllOrdered().stream().map(this::toPayload).toList();
	}

	@Transactional
	public RolePayload createRole(RolePayload payload) {
		AppRole role = new AppRole();
		applyRole(role, payload);
		return toPayload(roleRepo.save(role));
	}

	@Transactional
	public RolePayload updateRole(Long id, RolePayload payload) {
		AppRole role = role(id);
		if (role.isSystemRole()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "O perfil Admin sempre tem todas as permissões e não pode ser alterado.");
		}
		applyRole(role, payload);
		return toPayload(roleRepo.save(role));
	}

	@Transactional
	public void deleteRole(Long id) {
		AppRole role = role(id);
		if (role.isSystemRole()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "O perfil Admin não pode ser excluído.");
		}
		if (role.isDefaultRole()) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "Este é o perfil padrão para novos logins. Escolha outro padrão antes de excluí-lo.");
		}
		long users = userRepo.countByRoleId(id);
		if (users > 0) {
			throw new ResponseStatusException(HttpStatus.CONFLICT,
				users + " usuário(s) usam o perfil " + role.getName() + ". Mude o perfil deles antes de excluí-lo.");
		}
		roleRepo.delete(role);
	}

	private void applyRole(AppRole role, RolePayload payload) {
		String name = payload.name() == null ? "" : payload.name().trim();
		if (name.isEmpty()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Informe o nome do perfil.");
		}
		roleRepo.findByNameIgnoreCase(name)
			.filter(other -> !Objects.equals(other.getId(), role.getId()))
			.ifPresent(other -> {
				throw new ResponseStatusException(HttpStatus.CONFLICT, "Já existe um perfil chamado " + other.getName() + ".");
			});
		role.setName(name);
		role.setDescription(payload.description() == null || payload.description().isBlank() ? null : payload.description().trim());
		Set<Permission> permissions = EnumSet.noneOf(Permission.class);
		if (payload.permissions() != null) {
			payload.permissions().stream().filter(Objects::nonNull).forEach(permissions::add);
		}
		withImplied(permissions);
		role.setPermissions(permissions);

		if (Boolean.TRUE.equals(payload.defaultRole()) && !role.isDefaultRole()) {
			roleRepo.findAll().forEach(other -> {
				if (other.isDefaultRole()) {
					other.setDefaultRole(false);
					roleRepo.save(other);
				}
			});
			role.setDefaultRole(true);
		} else if (Boolean.FALSE.equals(payload.defaultRole()) && role.isDefaultRole()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
				"Sempre há um perfil padrão para novos logins: marque outro perfil como padrão em vez de desmarcar este.");
		}
	}

	/* ------------------------------------------------------------ helpers */

	private AppUser newUser(String email) {
		AppUser user = new AppUser();
		user.setEmail(email.trim().toLowerCase(Locale.ROOT));
		user.setRole(roleRepo.findFirstByDefaultRoleTrue()
			.orElseThrow(() -> new IllegalStateException("No default role configured")));
		return user;
	}

	/** The person with this email, created (named after the email) when there is none. */
	private Person ensurePerson(String email) {
		return personFor(email).orElseGet(() -> {
			String local = email.contains("@") ? email.substring(0, email.indexOf('@')) : email;
			String name = local.isEmpty() ? email : Character.toUpperCase(local.charAt(0)) + local.substring(1);
			if (personRepo.findByNameIgnoreCase(name).isPresent()) {
				name = email;
			}
			Person person = new Person();
			person.setName(name);
			person.setEmail(email);
			person.setNotes(AUTO_PERSON_NOTE);
			return personRepo.save(person);
		});
	}

	/** The directory entry linked to a login (same e-mail), if any. */
	public Optional<Long> personIdFor(String email) {
		return personFor(email).map(Person::getId);
	}

	private Optional<Person> personFor(String email) {
		return personRepo.findByEmailIgnoreCase(email).stream().findFirst();
	}

	private AppUser user(Long id) {
		return userRepo.findById(id)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Usuário não encontrado: " + id));
	}

	private AppRole role(Long id) {
		return roleRepo.findById(id)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Perfil não encontrado: " + id));
	}

	private List<String> serverAdminEmails() {
		if (adminEmailsConfig == null || adminEmailsConfig.isBlank()) {
			return List.of();
		}
		return Arrays.stream(adminEmailsConfig.split(","))
			.map(e -> e.trim().toLowerCase(Locale.ROOT))
			.filter(e -> !e.isEmpty())
			.toList();
	}

	static Set<Permission> effective(AppUser user) {
		if (user.getRole().isSystemRole()) {
			return EnumSet.allOf(Permission.class);
		}
		Set<Permission> result = EnumSet.noneOf(Permission.class);
		result.addAll(user.getRole().getPermissions());
		user.getOverrides().forEach((permission, granted) -> {
			if (granted) {
				result.add(permission);
			} else {
				result.remove(permission);
			}
		});
		withImplied(result);
		return result;
	}

	private static void withImplied(Set<Permission> permissions) {
		for (Permission p : List.copyOf(permissions)) {
			if (p.impliedView() != null) {
				permissions.add(p.impliedView());
			}
		}
	}

	private static Map<Permission, Boolean> copyOf(Map<Permission, Boolean> overrides) {
		Map<Permission, Boolean> copy = new EnumMap<>(Permission.class);
		copy.putAll(overrides);
		return copy;
	}

	private static List<Permission> sorted(Set<Permission> permissions) {
		return permissions.stream().sorted().toList();
	}

	private UserPayload toPayload(AppUser user) {
		boolean serverAdmin = isServerAdmin(user.getEmail());
		Optional<Person> person = personFor(user.getEmail());
		Set<Permission> effective = serverAdmin ? EnumSet.allOf(Permission.class) : effective(user);
		return new UserPayload(
			user.getId(),
			user.getEmail(),
			user.isActive(),
			user.getRole().getId(),
			user.getRole().getName(),
			copyOf(user.getOverrides()),
			sorted(effective),
			person.map(Person::getId).orElse(null),
			person.map(Person::getName).orElse(null),
			user.getCreatedAt(),
			user.getLastLoginAt(),
			serverAdmin
		);
	}

	private RolePayload toPayload(AppRole role) {
		Set<Permission> permissions = role.isSystemRole() ? EnumSet.allOf(Permission.class) : role.getPermissions();
		return new RolePayload(role.getId(), role.getName(), role.getDescription(), role.isSystemRole(),
			role.isDefaultRole(), sorted(permissions), userRepo.countByRoleId(role.getId()));
	}
}
