package com.salva.project.backend.api;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.salva.project.backend.api.dto.TransportRequestMedicationPayload;
import com.salva.project.backend.api.dto.TransportRequestPayload;
import com.salva.project.backend.api.dto.TransportRequestTeamPayload;
import com.salva.project.backend.domain.Medication;
import com.salva.project.backend.domain.TransportRequest;
import com.salva.project.backend.domain.TransportRequestMedication;
import com.salva.project.backend.domain.TransportRequestTeam;
import com.salva.project.backend.repository.TransportRequestRepository;

@Service
public class TransportRequestService {

	private final TransportRequestRepository repository;
	private final RequestStatusService statusService;
	private final MedicationService medicationService;

	public TransportRequestService(
		TransportRequestRepository repository,
		RequestStatusService statusService,
		MedicationService medicationService
	) {
		this.repository = repository;
		this.statusService = statusService;
		this.medicationService = medicationService;
	}

	@Transactional(readOnly = true)
	public List<TransportRequestPayload> findAll() {
		return repository.findAll().stream()
			.map(this::toPayload)
			.toList();
	}

	@Transactional(readOnly = true)
	public TransportRequestPayload findById(Long id) {
		TransportRequest entity = repository.findById(id)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Transport request not found: " + id));
		return toPayload(entity);
	}

	@Transactional
	public TransportRequestPayload create(TransportRequestPayload payload) {
		TransportRequest entity = new TransportRequest();
		applyPayload(entity, payload);
		return toPayload(repository.save(entity));
	}

	@Transactional
	public TransportRequestPayload update(Long id, TransportRequestPayload payload) {
		TransportRequest entity = repository.findById(id)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Transport request not found: " + id));
		applyPayload(entity, payload);
		return toPayload(repository.save(entity));
	}

	@Transactional
	public void delete(Long id) {
		if (!repository.existsById(id)) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Transport request not found: " + id);
		}
		repository.deleteById(id);
	}

	private void applyPayload(TransportRequest entity, TransportRequestPayload payload) {
		statusService.validateForRequest(payload.status(), entity.getStatus());
		entity.setStatus(payload.status());
		entity.setDescription(payload.description());
		entity.setRequester(payload.requester());
		entity.setRequesterIdNumber(payload.requesterIdNumber() != null ? payload.requesterIdNumber() : "");
		entity.setRequesterEmail(payload.requesterEmail() != null ? payload.requesterEmail() : "");
		entity.setServiceDate(payload.serviceDate());
		entity.setAmount(payload.amount());
		entity.setTax(payload.tax());
		entity.setExtraCost(payload.extraCost());
		if (payload.createdAt() != null) {
			entity.setCreatedAt(payload.createdAt());
		}
		if (payload.updatedAt() != null) {
			entity.setUpdatedAt(payload.updatedAt());
		}
		entity.setTeam(toTeamEntities(payload.team()));
		entity.setMedications(toMedicationEntities(payload.medications(), entity.getId()));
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
			.map(member -> {
				TransportRequestTeam entity = new TransportRequestTeam();
				entity.setId(member.id());
				entity.setPersonName(member.personName());
				entity.setRole(member.role());
				entity.setAmount(member.amount());
				return entity;
			})
			.toList();
	}

	private TransportRequestPayload toPayload(TransportRequest entity) {
		List<TransportRequestTeamPayload> teamPayload = entity.getTeam().stream()
			.map(member -> new TransportRequestTeamPayload(
				member.getId(),
				member.getPersonName(),
				member.getRole(),
				member.getAmount()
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
				.toList()
		);
	}
}
