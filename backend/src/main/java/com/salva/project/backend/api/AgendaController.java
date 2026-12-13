package com.salva.project.backend.api;

import java.time.LocalDate;
import java.util.List;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.salva.project.backend.api.dto.AgendaItemPayload;
import com.salva.project.backend.api.dto.ClientRequestPayload;
import com.salva.project.backend.api.dto.TransportRequestPayload;

/** The calendar of transports every signed-in user opens first. */
@RestController
@RequestMapping("/api/agenda")
public class AgendaController {

	private final TransportRequestService service;
	private final ClientRequestService clientRequests;
	private final BlockedDateService blockedDates;

	public AgendaController(TransportRequestService service, ClientRequestService clientRequests,
			BlockedDateService blockedDates) {
		this.service = service;
		this.clientRequests = clientRequests;
		this.blockedDates = blockedDates;
	}

	public record BlockPayload(String reason) {
	}

	@GetMapping
	public List<AgendaItemPayload> agenda(
		@RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
		@RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
		Viewer viewer
	) {
		return service.agenda(from, to, viewer);
	}

	/** A client asks for a transport; it waits for the team's approval. */
	@PostMapping("/requests")
	public TransportRequestPayload request(@RequestBody ClientRequestPayload payload, Viewer viewer) {
		return clientRequests.create(payload, viewer);
	}

	@GetMapping("/blocked")
	public List<BlockedDateService.BlockedDatePayload> blocked(
		@RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
		@RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
		Viewer viewer
	) {
		return blockedDates.list(from, to, viewer);
	}

	@PutMapping("/blocked/{day}")
	public BlockedDateService.BlockedDatePayload block(
		@PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate day,
		@RequestBody(required = false) BlockPayload payload,
		Viewer viewer
	) {
		return blockedDates.block(day, payload == null ? null : payload.reason(), viewer);
	}

	@DeleteMapping("/blocked/{day}")
	public ResponseEntity<Void> unblock(@PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate day, Viewer viewer) {
		blockedDates.unblock(day, viewer);
		return ResponseEntity.noContent().build();
	}
}
