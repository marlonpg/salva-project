package com.salva.project.backend.api;

import java.time.LocalDate;
import java.util.List;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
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

	public AgendaController(TransportRequestService service, ClientRequestService clientRequests) {
		this.service = service;
		this.clientRequests = clientRequests;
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
}
