package com.salva.project.backend.api;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.salva.project.backend.api.dto.TransportRequestMedicationPayload;
import com.salva.project.backend.api.dto.AgendaItemPayload;
import com.salva.project.backend.api.dto.TransportRequestPayload;
import com.salva.project.backend.api.dto.TransportRequestPaymentPayload;
import com.salva.project.backend.api.dto.TransportRequestTeamPayload;
import com.salva.project.backend.domain.Approval;
import com.salva.project.backend.domain.Medication;
import com.salva.project.backend.domain.PaymentMethod;
import com.salva.project.backend.domain.Person;
import com.salva.project.backend.domain.TransportRequest;
import com.salva.project.backend.domain.TransportRequestMedication;
import com.salva.project.backend.domain.TransportRequestPayment;
import com.salva.project.backend.domain.TransportRequestTeam;
import com.salva.project.backend.repository.TransportRequestRepository;

@Service
public class TransportRequestService {

	private final TransportRequestRepository repository;
	private final RequestStatusService statusService;
	private final MedicationService medicationService;
	private final PersonService personService;
	private final ZoneId zone;

	public TransportRequestService(
		TransportRequestRepository repository,
		RequestStatusService statusService,
		MedicationService medicationService,
		PersonService personService,
		@Value("${app.invoices.zone:America/Sao_Paulo}") String zone
	) {
		this.zone = ZoneId.of(zone);
		this.repository = repository;
		this.statusService = statusService;
		this.medicationService = medicationService;
		this.personService = personService;
	}

	/** The transports this viewer may see, with money removed when they may not see it. */
	@Transactional(readOnly = true)
	public List<TransportRequestPayload> findAll(Viewer viewer) {
		return repository.findAll().stream()
			.filter(e -> e.getApproval() == null) // clients' requests live in the approval panel until approved
			.map(this::toPayload)
			.filter(r -> RequestVisibility.visible(r, viewer))
			.map(r -> RequestVisibility.redact(r, viewer))
			.toList();
	}

	/**
	 * Transports dated between from and to (inclusive) that the viewer may see, for the Agenda.
	 * Clients get only today onwards; the range is capped at a bit over a year.
	 */
	@Transactional(readOnly = true)
	public List<AgendaItemPayload> agenda(LocalDate from, LocalDate to, Viewer viewer) {
		LocalDate start = RequestVisibility.agendaStart(from, LocalDate.now(zone), viewer);
		if (to.isBefore(start)) {
			return List.of();
		}
		if (ChronoUnit.DAYS.between(start, to) > 400) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Período muito longo para a agenda.");
		}
		return repository.findAll().stream()
			.filter(e -> e.getServiceDate() != null && !e.getServiceDate().isBefore(start) && !e.getServiceDate().isAfter(to))
			.filter(e -> e.getApproval() != Approval.REJECTED || !viewer.staff())
			.map(this::toPayload)
			.filter(r -> RequestVisibility.visible(r, viewer))
			.map(r -> RequestVisibility.agendaItem(r, viewer))
			.sorted(Comparator.comparing(AgendaItemPayload::serviceDate)
				.thenComparing(AgendaItemPayload::serviceTime, Comparator.nullsLast(Comparator.naturalOrder())))
			.toList();
	}

	@Transactional(readOnly = true)
	public TransportRequestPayload findById(Long id, Viewer viewer) {
		return RequestVisibility.redact(visiblePayload(id, viewer), viewer);
	}

	@Transactional
	public TransportRequestPayload create(TransportRequestPayload payload, Viewer viewer) {
		if (!viewer.seesAll()) {
			throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Você só pode editar os seus transportes.");
		}
		TransportRequest entity = new TransportRequest();
		applyPayload(entity, payload, viewer.editsEverything());
		return RequestVisibility.redact(toPayload(repository.save(entity)), viewer);
	}

	/**
	 * Saves a transport. Someone who sees only their own trips may change its details (status, date,
	 * description, medications) but not the team, values, payments or requester: those stay as they are.
	 */
	@Transactional
	public TransportRequestPayload update(Long id, TransportRequestPayload payload, Viewer viewer) {
		visiblePayload(id, viewer);
		TransportRequest entity = repository.findById(id).orElseThrow();
		applyPayload(entity, payload, viewer.editsEverything());
		return RequestVisibility.redact(toPayload(repository.save(entity)), viewer);
	}

	@Transactional
	public void delete(Long id, Viewer viewer) {
		if (!viewer.seesAll()) {
			throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Só quem vê todas as solicitações pode excluir.");
		}
		if (!repository.existsById(id)) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Transport request not found: " + id);
		}
		repository.deleteById(id);
	}

	/** Not found also when it exists but is someone else's: don't reveal what you can't see. */
	private TransportRequestPayload visiblePayload(Long id, Viewer viewer) {
		return repository.findById(id)
			.map(this::toPayload)
			.filter(r -> RequestVisibility.visible(r, viewer))
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Solicitação não encontrada: " + id));
	}

	private void applyPayload(TransportRequest entity, TransportRequestPayload payload, boolean everything) {
		statusService.validateForRequest(payload.status(), entity.getStatus());
		entity.setStatus(payload.status());
		// everything but the status is optional: old cases often lack CPF, email, date or values
		entity.setDescription(payload.description() != null ? payload.description().trim() : "");
		entity.setServiceDate(payload.serviceDate());
		// the logistics of the trip: also editable by the team members who take part in it
		entity.setServiceTime(payload.serviceTime());
		entity.setPickupAddress(blankToNull(payload.pickupAddress(), 500));
		entity.setDestinationAddress(blankToNull(payload.destinationAddress(), 500));
		entity.setPatientName(blankToNull(payload.patientName(), 120));
		entity.setPatientSpecies(blankToNull(payload.patientSpecies(), 60));
		entity.setContact(blankToNull(payload.contact(), 255));
		entity.setMedications(toMedicationEntities(payload.medications(), entity.getId()));
		if (!everything) {
			return;
		}
		Person requester = personService.resolve(payload.requester(), payload.requesterIdNumber(), payload.requesterEmail());
		entity.setRequesterPerson(requester);
		entity.setRequester(requester != null ? requester.getName() : "");
		entity.setRequesterIdNumber(payload.requesterIdNumber() != null ? payload.requesterIdNumber() : "");
		entity.setRequesterEmail(payload.requesterEmail() != null ? payload.requesterEmail() : "");
		entity.setAmount(orZero(payload.amount()));
		entity.setTax(orZero(payload.tax()));
		entity.setExtraCost(orZero(payload.extraCost()));
		if (payload.createdAt() != null) {
			entity.setCreatedAt(payload.createdAt());
		}
		if (payload.updatedAt() != null) {
			entity.setUpdatedAt(payload.updatedAt());
		}
		entity.setTeam(toTeamEntities(payload.team()));
		entity.setTeamPaidOn(payload.teamPaidOn());
		entity.setPayments(toPaymentEntities(payload.payments(), payload.amount()));
	}

	private List<TransportRequestPayment> toPaymentEntities(List<TransportRequestPaymentPayload> payload, BigDecimal amount) {
		if (payload == null || payload.isEmpty()) {
			return List.of();
		}
		BigDecimal total = BigDecimal.ZERO;
		List<TransportRequestPayment> payments = new java.util.ArrayList<>();
		for (TransportRequestPaymentPayload line : payload) {
			if (line.paidOn() == null) {
				throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Informe a data de cada pagamento.");
			}
			if (line.amount() == null || line.amount().signum() <= 0) {
				throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Informe o valor de cada pagamento.");
			}
			TransportRequestPayment payment = new TransportRequestPayment();
			payment.setPaidOn(line.paidOn());
			payment.setAmount(line.amount());
			payment.setMethod(line.method() != null ? line.method() : PaymentMethod.PIX);
			payment.setNote(line.note() == null || line.note().isBlank() ? null : line.note().trim());
			payments.add(payment);
			total = total.add(line.amount());
		}
		if (amount != null && total.compareTo(amount) > 0) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
				"Os pagamentos somam R$ " + total.toPlainString() + ", mais que o valor do serviço (R$ " + amount.toPlainString() + ").");
		}
		return payments;
	}

	/**
	 * Builds the medication rows and checks stock: each medication's total on this request must fit
	 * in what is left after every OTHER request's usage (so editing a request doesn't count itself).
	 */
	private List<TransportRequestMedication> toMedicationEntities(List<TransportRequestMedicationPayload> payload, Long requestId) {
		if (payload == null || payload.isEmpty()) {
			return List.of();
		}
		Map<Long, BigDecimal> totals = new LinkedHashMap<>();
		for (TransportRequestMedicationPayload line : payload) {
			if (line.medicationId() == null) {
				throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Escolha o medicamento em cada linha de medicação.");
			}
			if (line.quantity() == null || line.quantity().signum() <= 0) {
				throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Informe a quantidade usada de cada medicamento.");
			}
			totals.merge(line.medicationId(), line.quantity(), BigDecimal::add);
		}
		Map<Long, Medication> medications = new LinkedHashMap<>();
		for (Map.Entry<Long, BigDecimal> total : totals.entrySet()) {
			Medication medication = medicationService.get(total.getKey());
			BigDecimal available = medicationService.available(medication, requestId);
			if (total.getValue().compareTo(available) > 0) {
				throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
					"Estoque insuficiente de " + medication.getName()
						+ (medication.getBatchNumber() != null ? " (lote " + medication.getBatchNumber() + ")" : "")
						+ ": disponível " + available.stripTrailingZeros().toPlainString() + " " + medication.getUnit() + ".");
			}
			medications.put(medication.getId(), medication);
		}
		return payload.stream()
			.map(line -> {
				TransportRequestMedication usage = new TransportRequestMedication();
				usage.setMedication(medications.get(line.medicationId()));
				usage.setQuantity(line.quantity());
				return usage;
			})
			.toList();
	}

	private List<TransportRequestTeam> toTeamEntities(List<TransportRequestTeamPayload> teamPayload) {
		if (teamPayload == null) {
			return List.of();
		}
		return teamPayload.stream()
			.filter(member -> member.personName() != null && !member.personName().isBlank())
			.map(member -> {
				TransportRequestTeam entity = new TransportRequestTeam();
				entity.setId(member.id());
				Person person = personService.resolve(member.personName(), null, null);
				entity.setPerson(person);
				entity.setPersonName(person != null ? person.getName() : member.personName());
				entity.setRole(member.role());
				entity.setAmount(orZero(member.amount()));
				return entity;
			})
			.toList();
	}

	TransportRequestPayload toPayload(TransportRequest entity) {
		List<TransportRequestTeamPayload> teamPayload = entity.getTeam().stream()
			.map(member -> new TransportRequestTeamPayload(
				member.getId(),
				member.getPersonName(),
				member.getRole(),
				member.getAmount(),
				member.getPerson() != null ? member.getPerson().getId() : null
			))
			.toList();

		return new TransportRequestPayload(
			entity.getId(),
			entity.getStatus(),
			entity.getDescription(),
			entity.getRequester(),
			entity.getRequesterIdNumber(),
			entity.getRequesterEmail(),
			entity.getServiceDate(),
			entity.getCreatedAt(),
			entity.getUpdatedAt(),
			entity.getAmount(),
			entity.getTax(),
			entity.getExtraCost(),
			teamPayload,
			entity.getMedications().stream()
				.map(usage -> new TransportRequestMedicationPayload(
					usage.getId(),
					usage.getMedication().getId(),
					usage.getMedication().getName(),
					usage.getMedication().getUnit(),
					usage.getQuantity()))
				.toList(),
			entity.getRequesterPerson() != null ? entity.getRequesterPerson().getId() : null,
			entity.getPayments().stream()
				.map(p -> new TransportRequestPaymentPayload(p.getId(), p.getPaidOn(), p.getAmount(), p.getMethod(), p.getNote()))
				.toList(),
			entity.getServiceTime(),
			entity.getPickupAddress(),
			entity.getDestinationAddress(),
			entity.getPatientName(),
			entity.getPatientSpecies(),
			entity.getContact(),
			entity.getApproval() == null ? null : entity.getApproval().name(),
			entity.getApprovalNote(),
			entity.getTeamPaidOn()
		);
	}

	static String blankToNull(String value, int max) {
		if (value == null || value.isBlank()) {
			return null;
		}
		String trimmed = value.trim();
		if (trimmed.length() > max) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Texto muito longo (máximo " + max + " caracteres).");
		}
		return trimmed;
	}

	private static BigDecimal orZero(BigDecimal value) {
		return value != null ? value : BigDecimal.ZERO;
	}
}
