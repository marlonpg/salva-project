package com.salva.project.backend.api;

import java.util.List;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** The Rotinas tab in Notificações (same permission: NOTIFICATIONS_MANAGE). */
@RestController
@RequestMapping("/api/notifications/routines")
public class RoutineController {

	private final RoutineService service;

	public RoutineController(RoutineService service) {
		this.service = service;
	}

	@GetMapping
	public List<RoutineService.RoutinePayload> list() {
		return service.list();
	}

	@PutMapping("/{code}")
	public RoutineService.RoutinePayload update(@PathVariable String code, @RequestBody RoutineService.RoutineUpdate update) {
		return service.update(code, update);
	}

	@PostMapping("/{code}/run")
	public RoutineService.RoutinePayload run(@PathVariable String code) {
		return service.runNow(code);
	}
}
