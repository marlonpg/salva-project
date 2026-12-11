package com.salva.project.backend.api;

import java.util.List;
import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.salva.project.backend.config.AuthInterceptor;

/** Notificações. Requires NOTIFICATIONS_MANAGE (enforced in AuthInterceptor). */
@RestController
@RequestMapping("/api/notifications")
public class NotificationController {

	private final NotificationService service;

	public NotificationController(NotificationService service) {
		this.service = service;
	}

	@GetMapping
	public List<NotificationService.NotificationPayload> list() {
		return service.list();
	}

	@GetMapping("/pending-count")
	public Map<String, Long> pendingCount() {
		return Map.of("pending", service.countPending());
	}

	@PutMapping("/{id}")
	public NotificationService.NotificationPayload update(@PathVariable Long id,
			@RequestBody NotificationService.NotificationUpdate update) {
		return service.update(id, update);
	}

	@PostMapping("/{id}/send")
	public NotificationService.NotificationPayload send(@PathVariable Long id,
			@RequestAttribute(AuthInterceptor.USER_EMAIL) String reviewer) {
		return service.send(id, reviewer);
	}

	@PostMapping("/{id}/discard")
	public NotificationService.NotificationPayload discard(@PathVariable Long id,
			@RequestAttribute(AuthInterceptor.USER_EMAIL) String reviewer) {
		return service.discard(id, reviewer);
	}
}
