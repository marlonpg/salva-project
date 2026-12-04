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

import com.salva.project.backend.api.dto.RequestStatusPayload;

/** Request statuses, managed by any signed-in team member. */
@RestController
@RequestMapping("/api/statuses")
public class RequestStatusController {

	private final RequestStatusService service;

	public RequestStatusController(RequestStatusService service) {
		this.service = service;
	}

	@GetMapping
	public List<RequestStatusPayload> findAll() {
		return service.findAll();
	}

	@PostMapping
	public ResponseEntity<RequestStatusPayload> create(@RequestBody RequestStatusPayload payload) {
		return ResponseEntity.status(HttpStatus.CREATED).body(service.create(payload));
	}

	@PutMapping("/{id}")
	public RequestStatusPayload update(@PathVariable Long id, @RequestBody RequestStatusPayload payload) {
		return service.update(id, payload);
	}

	@DeleteMapping("/{id}")
	public ResponseEntity<Void> delete(@PathVariable Long id) {
		service.delete(id);
		return ResponseEntity.noContent().build();
	}

	@PutMapping("/order")
	public List<RequestStatusPayload> reorder(@RequestBody List<Long> ids) {
		return service.reorder(ids);
	}
}
