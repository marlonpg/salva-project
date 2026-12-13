package com.salva.project.backend.api;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.salva.project.backend.api.dto.ClientRequestPayload;
import com.salva.project.backend.api.dto.TransportRequestPayload;
import com.salva.project.backend.domain.Approval;
import com.salva.project.backend.domain.Notification;
import com.salva.project.backend.domain.Person;
import com.salva.project.backend.domain.TransportRequest;
import com.salva.project.backend.repository.NotificationRepository;
import com.salva.project.backend.repository.PersonRepository;
import com.salva.project.backend.repository.TransportRequestRepository;

/**
 * Transports clients ask for on the Agenda: they wait in the approval panel, and every answer
 * becomes a pending e-mail in Notificações that the manager sends or discards.
 */
@Service
public class ClientRequestService {

	/** Enough for a family with several pets; stops a stuck button from flooding the panel. */
	static final int MAX_PENDING_PER_CLIENT = 5;
	private static final Pattern EMAIL = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");

	private final TransportRequestRepository repository;
	private final TransportRequestService requests;
	private final RequestStatusService statuses;
	private final PersonRepository people;
	private final NotificationRepository notifications;
	private final ZoneId zone;
	private final BlockedDateService blockedDates;

	public ClientRequestService(TransportRequestRepository repository, TransportRequestService requests,
			RequestStatusService statuses, PersonRepository people, NotificationRepository notifications,
			BlockedDateService blockedDates, @Value("${app.invoices.zone:America/Sao_Paulo}") String zone) {
		this.repository = repository;
		this.requests = requests;
		this.statuses = statuses;
		this.people = people;
		this.notifications = notifications;
		this.zone = ZoneId.of(zone);
		this.blockedDates = blockedDates;
	}

	@Transactional
	public TransportRequestPayload create(ClientRequestPayload payload, Viewer viewer) {
		if (viewer.personId() == null) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
				"Seu login ainda não está ligado a um cadastro. Fale com a Equipe Salva.");
		}
		if (payload.serviceDate() == null || payload.serviceDate().isBefore(LocalDate.now(zone))) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Escolha uma data de hoje em diante.");
		}
		if (blockedDates.isBlocked(payload.serviceDate())) {
			throw new ResponseStatusException(HttpStatus.CONFLICT,
				"Este dia não está disponível para pedidos. Escolha outra data ou fale com a Equipe Salva.");
		}
		String pickup = TransportRequestService.blankToNull(payload.pickupAddress(), 500);
		String destination = TransportRequestService.blankToNull(payload.destinationAddress(), 500);
		String patient = TransportRequestService.blankToNull(payload.patientName(), 120);
		String contact = TransportRequestService.blankToNull(payload.contact(), 255);
		if (pickup == null || destination == null || patient == null || contact == null) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Preencha paciente, origem, destino e contato.");
		}
		long pending = repository.findAll().stream()
			.filter(r -> r.getApproval() == Approval.PENDING && r.getRequesterPerson() != null
				&& viewer.personId().equals(r.getRequesterPerson().getId()))
			.count();
		if (pending >= MAX_PENDING_PER_CLIENT) {
			throw new ResponseStatusException(HttpStatus.CONFLICT,
				"Você já tem " + pending + " pedidos aguardando resposta. Aguarde a Equipe Salva responder.");
		}
		Person person = people.findById(viewer.personId()).orElseThrow();

		TransportRequest entity = new TransportRequest();
		entity.setApproval(Approval.PENDING);
		entity.setStatus(statuses.defaultOpenCode());
		entity.setDescription(notes(payload.notes()));
		entity.setRequester(person.getName());
		entity.setRequesterPerson(person);
		entity.setRequesterIdNumber(person.getDocument() == null ? "" : person.getDocument());
		entity.setRequesterEmail(person.getEmail() == null ? viewer.email() : person.getEmail());
		entity.setServiceDate(payload.serviceDate());
		entity.setServiceTime(payload.serviceTime());
		entity.setPickupAddress(pickup);
		entity.setDestinationAddress(destination);
		entity.setPatientName(patient);
		entity.setPatientSpecies(TransportRequestService.blankToNull(payload.patientSpecies(), 60));
		entity.setContact(contact);
		entity.setAmount(BigDecimal.ZERO);
		entity.setTax(BigDecimal.ZERO);
		return requests.toPayload(repository.save(entity));
	}

	/** Requests waiting for an answer, oldest date first. Only for who sees everything. */
	@Transactional(readOnly = true)
	public List<TransportRequestPayload> pending(Viewer viewer) {
		requireManager(viewer);
		return repository.findAll().stream()
			.filter(r -> r.getApproval() == Approval.PENDING)
			.sorted((a, b) -> a.getServiceDate().compareTo(b.getServiceDate()))
			.map(requests::toPayload)
			.toList();
	}

	/** It becomes a normal transport (with any changes the team made) and a confirmation e-mail waits for review. */
	@Transactional
	public TransportRequestPayload approve(Long id, Viewer viewer) {
		requireManager(viewer);
		TransportRequest entity = pendingRequest(id);
		entity.setApproval(null);
		entity.setApprovalNote(null);
		queueEmail(entity, Notification.Kind.REQUEST_APPROVED,
			RequestMessages.approvedSubject(entity.getServiceDate()),
			RequestMessages.approvedBody(entity.getRequester(), entity.getServiceDate(), entity.getServiceTime(),
				entity.getPatientName()));
		return requests.toPayload(repository.save(entity));
	}

	@Transactional
	public TransportRequestPayload reject(Long id, String reason, Viewer viewer) {
		requireManager(viewer);
		TransportRequest entity = pendingRequest(id);
		entity.setApproval(Approval.REJECTED);
		entity.setApprovalNote(TransportRequestService.blankToNull(reason, 500));
		queueEmail(entity, Notification.Kind.REQUEST_REJECTED,
			RequestMessages.rejectedSubject(entity.getServiceDate()),
			RequestMessages.rejectedBody(entity.getRequester(), entity.getServiceDate(), entity.getApprovalNote()));
		return requests.toPayload(repository.save(entity));
	}

	private void queueEmail(TransportRequest request, Notification.Kind kind, String subject, String body) {
		Notification n = new Notification();
		n.setKind(kind);
		n.setChannel(Notification.Channel.EMAIL);
		n.setPerson(request.getRequesterPerson());
		n.setRecipientName(request.getRequester());
		n.setRecipient(recipientFor(request));
		n.setSubject(subject);
		n.setBody(body);
		notifications.save(n);
	}

	/** The contact they gave when it is an e-mail; otherwise the e-mail on file (may be empty: the manager fills it in). */
	static String recipientFor(TransportRequest request) {
		if (request.getContact() != null && EMAIL.matcher(request.getContact().trim()).matches()) {
			return request.getContact().trim();
		}
		Person person = request.getRequesterPerson();
		if (person != null && person.getEmail() != null && !person.getEmail().isBlank()) {
			return person.getEmail().trim();
		}
		return request.getRequesterEmail() == null ? "" : request.getRequesterEmail().trim();
	}

	private TransportRequest pendingRequest(Long id) {
		TransportRequest entity = repository.findById(id)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Pedido não encontrado."));
		if (entity.getApproval() != Approval.PENDING) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "Este pedido já foi respondido.");
		}
		return entity;
	}

	private static void requireManager(Viewer viewer) {
		if (!viewer.editsEverything()) {
			throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Só a administração responde pedidos de clientes.");
		}
	}

	private static String notes(String raw) {
		String text = TransportRequestService.blankToNull(raw, 500);
		return text == null ? "Pedido pelo cliente" : text;
	}
}
