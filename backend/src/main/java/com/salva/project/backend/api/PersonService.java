package com.salva.project.backend.api;

import java.util.List;
import java.util.Objects;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.salva.project.backend.api.dto.PersonPayload;
import com.salva.project.backend.domain.Person;
import com.salva.project.backend.repository.PersonRepository;

@Service
public class PersonService {

	private final PersonRepository repository;

	public PersonService(PersonRepository repository) {
		this.repository = repository;
	}

	@Transactional(readOnly = true)
	public List<PersonPayload> findAll() {
		return repository.findAllOrdered().stream().map(PersonService::toPayload).toList();
	}

	@Transactional
	public PersonPayload create(PersonPayload payload) {
		Person entity = new Person();
		apply(entity, payload);
		return toPayload(repository.save(entity));
	}

	/** Saves the person and refreshes the copies of their name/document/email kept on requests. */
	@Transactional
	public PersonPayload update(Long id, PersonPayload payload) {
		Person entity = get(id);
		String previousName = entity.getName();
		String previousDocument = blankToEmpty(entity.getDocument());
		String previousEmail = blankToEmpty(entity.getEmail());
		apply(entity, payload);
		Person saved = repository.saveAndFlush(entity);

		if (!saved.getName().equals(previousName)) {
			repository.renameOnRequests(id, saved.getName());
			repository.renameOnTeams(id, saved.getName());
		}
		String document = blankToEmpty(saved.getDocument());
		if (!document.isEmpty() && !document.equals(previousDocument)) {
			repository.updateDocumentOnRequests(id, previousDocument, document);
		}
		String email = blankToEmpty(saved.getEmail());
		if (!email.isEmpty() && !email.equals(previousEmail)) {
			repository.updateEmailOnRequests(id, previousEmail, email);
		}
		return toPayload(saved);
	}

	@Transactional
	public void delete(Long id) {
		Person entity = get(id);
		long asRequester = repository.countAsRequester(id);
		long asTeam = repository.countAsTeamMember(id);
		if (asRequester + asTeam > 0) {
			throw new ResponseStatusException(HttpStatus.CONFLICT,
				entity.getName() + " aparece em " + (asRequester + asTeam) + " registro(s) de solicitações e não pode ser excluída. "
					+ "Desative a pessoa para escondê-la das listas sem perder o histórico.");
		}
		repository.delete(entity);
	}

	/**
	 * The person behind a name typed on a request: found ignoring case, or created on the fly so
	 * nobody has to visit the directory first. Fills in a missing document/email when one is given.
	 */
	@Transactional
	public Person resolve(String rawName, String document, String email) {
		String name = trim(rawName);
		if (name == null) {
			return null;
		}
		Person person = repository.findByNameIgnoreCase(name).orElseGet(() -> {
			Person created = new Person();
			created.setName(name);
			return created;
		});
		if (person.getDocument() == null && trim(document) != null) {
			person.setDocument(trim(document));
		}
		// an email links a person to a login, so it is only filled in when nobody else has it
		if (person.getEmail() == null && trim(email) != null && repository.findByEmailIgnoreCase(trim(email)).isEmpty()) {
			person.setEmail(trim(email));
		}
		return repository.save(person);
	}

	private Person get(Long id) {
		return repository.findById(id)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Pessoa não encontrada: " + id));
	}

	private void apply(Person entity, PersonPayload payload) {
		String name = trim(payload.name());
		if (name == null) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Informe o nome.");
		}
		repository.findByNameIgnoreCase(name)
			.filter(other -> !Objects.equals(other.getId(), entity.getId()))
			.ifPresent(other -> {
				throw new ResponseStatusException(HttpStatus.CONFLICT, "Já existe uma pessoa chamada " + other.getName() + ".");
			});
		String email = trim(payload.email());
		if (email != null) {
			repository.findByEmailIgnoreCase(email).stream()
				.filter(other -> !Objects.equals(other.getId(), entity.getId()))
				.findFirst()
				.ifPresent(other -> {
					throw new ResponseStatusException(HttpStatus.CONFLICT,
						"O email " + email + " já é de " + other.getName() + ". Cada email liga uma pessoa a um login, por isso não pode se repetir.");
				});
		}
		entity.setName(name);
		entity.setDocument(trim(payload.document()));
		entity.setEmail(trim(payload.email()));
		entity.setPhone(trim(payload.phone()));
		entity.setPixKey(trim(payload.pixKey()));
		entity.setNotes(trim(payload.notes()));
		entity.setActive(payload.active() == null || payload.active());
	}

	private static String trim(String value) {
		return value == null || value.isBlank() ? null : value.trim();
	}

	private static String blankToEmpty(String value) {
		return value == null ? "" : value.trim();
	}

	private static PersonPayload toPayload(Person p) {
		return new PersonPayload(p.getId(), p.getName(), p.getDocument(), p.getEmail(), p.getPhone(), p.getPixKey(),
			p.getNotes(), p.isActive(), p.getCreatedAt());
	}
}
