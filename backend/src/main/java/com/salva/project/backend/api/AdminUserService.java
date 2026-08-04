package com.salva.project.backend.api;

import java.util.List;
import java.util.stream.Collectors;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.salva.project.backend.api.dto.AdminRoleDTO;
import com.salva.project.backend.api.dto.AdminUserDTO;
import com.salva.project.backend.api.dto.AdminUserPayload;
import com.salva.project.backend.api.dto.AdminUserRolePayload;
import com.salva.project.backend.domain.AdminUser;
import com.salva.project.backend.domain.AdminUserRole;
import com.salva.project.backend.repository.AdminRoleRepository;
import com.salva.project.backend.repository.AdminUserRepository;
import com.salva.project.backend.repository.AdminUserRoleRepository;

@Service
public class AdminUserService {

	private final AdminUserRepository userRepo;
	private final AdminRoleRepository roleRepo;
	private final AdminUserRoleRepository userRoleRepo;

	public AdminUserService(
		AdminUserRepository userRepo,
		AdminRoleRepository roleRepo,
		AdminUserRoleRepository userRoleRepo
	) {
		this.userRepo = userRepo;
		this.roleRepo = roleRepo;
		this.userRoleRepo = userRoleRepo;
	}

	public List<AdminUserDTO> getAllUsers() {
		return userRepo.findAll().stream()
			.map(this::toDTO)
			.collect(Collectors.toList());
	}

	public AdminUserDTO getUserById(Long id) {
		AdminUser user = userRepo.findById(id)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
		return toDTO(user);
	}

	public AdminUserDTO getUserByEmail(String email) {
		AdminUser user = userRepo.findByEmail(email)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
		return toDTO(user);
	}

	@Transactional
	public AdminUserDTO createUser(AdminUserPayload payload) {
		if (userRepo.findByEmail(payload.email()).isPresent()) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "Email already exists");
		}

		AdminUser user = new AdminUser(payload.email(), payload.fullName());
		user.setIsActive(payload.isActive() != null ? payload.isActive() : true);
		AdminUser saved = userRepo.save(user);
		return toDTO(saved);
	}

	@Transactional
	public AdminUserDTO updateUser(Long id, AdminUserPayload payload) {
		AdminUser user = userRepo.findById(id)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));

		user.setFullName(payload.fullName());
		if (payload.isActive() != null) {
			user.setIsActive(payload.isActive());
		}

		AdminUser updated = userRepo.save(user);
		return toDTO(updated);
	}

	@Transactional
	public void deleteUser(Long id) {
		AdminUser user = userRepo.findById(id)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));

		userRoleRepo.findByUser(user).forEach(userRoleRepo::delete);
		userRepo.delete(user);
	}

	@Transactional
	public AdminUserDTO assignRoles(Long userId, AdminUserRolePayload payload) {
		AdminUser user = userRepo.findById(userId)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));

		userRoleRepo.findByUser(user).forEach(userRoleRepo::delete);

		for (Long roleId : payload.roleIds()) {
			var role = roleRepo.findById(roleId)
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Role not found"));
			userRoleRepo.save(new AdminUserRole(user, role));
		}

		return toDTO(user);
	}

	private AdminUserDTO toDTO(AdminUser user) {
		List<AdminUserRole> userRoles = userRoleRepo.findByUser(user);
		List<AdminRoleDTO> roleDTOs = userRoles.stream()
			.map(ur -> AdminRoleService.roleToDTO(ur.getRole()))
			.collect(Collectors.toList());

		return new AdminUserDTO(
			user.getId(),
			user.getEmail(),
			user.getFullName(),
			user.getIsActive(),
			roleDTOs,
			user.getCreatedAt(),
			user.getUpdatedAt()
		);
	}
}
