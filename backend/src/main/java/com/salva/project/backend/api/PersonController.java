package com.salva.project.backend.api;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.salva.project.backend.api.dto.PersonPayload;

/** Directory of requesters and team members, managed by any signed-in team member. */
@RestController
@RequestMapping("/api/people")
public class PersonController {

	private final PersonService service;

	public PersonController(PersonService service) {
		this.service = service;
	}

	@GetMapping
	public List<PersonPayload> findAll() {
		return service.findAll();
	}

	@PostMapping
	public ResponseEntity<PersonPayload> create(@RequestBody PersonPayload payload) {
		return ResponseEntity.status(HttpStatus.CREATED).body(service.create(payload));
	}

	@PutMapping("/{id}")
	public PersonPayload update(@PathVariable Long id, @RequestBody PersonPayload payload) {
		return service.update(id, payload);
	}

	@DeleteMapping("/{id}")
	public ResponseEntity<Void> delete(@PathVariable Long id) {
		service.delete(id);
		return ResponseEntity.noContent().build();
	}
}
