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

import com.salva.project.backend.api.dto.RolePayload;
import com.salva.project.backend.api.dto.UserPayload;

/** Users and roles. Requires USERS_MANAGE (enforced in AuthInterceptor). */
@RestController
@RequestMapping("/api/admin")
public class AccessController {

	private final AccessService service;

	public AccessController(AccessService service) {
		this.service = service;
	}

	@GetMapping("/users")
	public List<UserPayload> users() {
		return service.users();
	}

	@PutMapping("/users/{id}")
	public UserPayload updateUser(@PathVariable Long id, @RequestBody UserPayload payload) {
		return service.updateUser(id, payload);
	}

	public record LinkPersonPayload(Long personId) {
	}

	@PutMapping("/users/{id}/person")
	public UserPayload linkPerson(@PathVariable Long id, @RequestBody LinkPersonPayload payload) {
		return service.linkPerson(id, payload.personId());
	}

	@GetMapping("/roles")
	public List<RolePayload> roles() {
		return service.roles();
	}

	@PostMapping("/roles")
	public ResponseEntity<RolePayload> createRole(@RequestBody RolePayload payload) {
		return ResponseEntity.status(HttpStatus.CREATED).body(service.createRole(payload));
	}

	@PutMapping("/roles/{id}")
	public RolePayload updateRole(@PathVariable Long id, @RequestBody RolePayload payload) {
		return service.updateRole(id, payload);
	}

	@DeleteMapping("/roles/{id}")
	public ResponseEntity<Void> deleteRole(@PathVariable Long id) {
		service.deleteRole(id);
		return ResponseEntity.noContent().build();
	}
}
