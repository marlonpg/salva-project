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

import com.salva.project.backend.api.dto.MedicationPayload;

/** Medication stock, managed by any signed-in team member. */
@RestController
@RequestMapping("/api/medications")
public class MedicationController {

	private final MedicationService service;

	public MedicationController(MedicationService service) {
		this.service = service;
	}

	@GetMapping
	public List<MedicationPayload> findAll(Viewer viewer) {
		return service.findAll(viewer);
	}

	@PostMapping
	public ResponseEntity<MedicationPayload> create(@RequestBody MedicationPayload payload) {
		return ResponseEntity.status(HttpStatus.CREATED).body(service.create(payload));
	}

	@PutMapping("/{id}")
	public MedicationPayload update(@PathVariable Long id, @RequestBody MedicationPayload payload, Viewer viewer) {
		return service.update(id, payload, viewer);
	}

	@DeleteMapping("/{id}")
	public ResponseEntity<Void> delete(@PathVariable Long id) {
		service.delete(id);
		return ResponseEntity.noContent().build();
	}
}
