package com.salva.project.backend.api;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.salva.project.backend.api.dto.MedicationPayload;
import com.salva.project.backend.api.dto.MedicationUsagePayload;
import com.salva.project.backend.domain.Medication;
import com.salva.project.backend.domain.TransportRequestMedication;
import com.salva.project.backend.repository.MedicationRepository;
import com.salva.project.backend.repository.TransportRequestMedicationRepository;

@Service
public class MedicationService {

	private final MedicationRepository repository;
	private final TransportRequestMedicationRepository usageRepository;

	public MedicationService(MedicationRepository repository, TransportRequestMedicationRepository usageRepository) {
		this.repository = repository;
		this.usageRepository = usageRepository;
	}

	/**
	 * Stock with its usage. Quantities always count every transport; the list of transports that used
	 * each batch shows only the ones the viewer may see.
	 */
	@Transactional(readOnly = true)
	public List<MedicationPayload> findAll(Viewer viewer) {
		Map<Long, List<TransportRequestMedication>> usagesByMedication = new HashMap<>();
		for (TransportRequestMedication usage : usageRepository.findAllWithRequest()) {
			usagesByMedication.computeIfAbsent(usage.getMedication().getId(), id -> new ArrayList<>()).add(usage);
		}
		return repository.findAllByOrderByNameAscExpiryDateAsc().stream()
			.map(m -> toPayload(m, usagesByMedication.getOrDefault(m.getId(), List.of()), viewer))
			.toList();
	}

	private static boolean usageVisible(TransportRequestMedication usage, Viewer viewer) {
		if (viewer == null || viewer.seesAll()) {
			return true;
		}
		var request = usage.getTransportRequest();
		Long me = viewer.personId();
		return me != null && ((request.getRequesterPerson() != null && me.equals(request.getRequesterPerson().getId()))
			|| request.getTeam().stream().anyMatch(t -> t.getPerson() != null && me.equals(t.getPerson().getId())));
	}

	@Transactional
	public MedicationPayload create(MedicationPayload payload) {
		Medication entity = new Medication();
		apply(entity, payload);
		return toPayload(repository.save(entity), List.of());
	}

	@Transactional
	public MedicationPayload update(Long id, MedicationPayload payload, Viewer viewer) {
		Medication entity = get(id);
		apply(entity, payload);
		BigDecimal used = usedTotal(id);
		if (entity.getQuantity().compareTo(used) < 0) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
				"A quantidade não pode ser menor que o já utilizado nos transportes (" + used.stripTrailingZeros().toPlainString()
					+ " " + entity.getUnit() + ").");
		}
		Medication saved = repository.save(entity);
		return findAll(viewer).stream().filter(m -> m.id().equals(saved.getId())).findFirst().orElseThrow();
	}

	@Transactional
	public void delete(Long id) {
		Medication entity = get(id);
		long usages = usageRepository.countByMedicationId(id);
		if (usages > 0) {
			throw new ResponseStatusException(HttpStatus.CONFLICT,
				"Este medicamento foi usado em " + usages + " transporte(s) e não pode ser excluído. "
					+ "Remova-o desses transportes antes, se for realmente um erro de cadastro.");
		}
		repository.delete(entity);
	}

	/** Quantity still available, not counting what `excludeRequestId` uses (the request being edited). */
	@Transactional(readOnly = true)
	public BigDecimal available(Medication medication, Long excludeRequestId) {
		BigDecimal used = usageRepository.sumUsed(medication.getId(), excludeRequestId == null ? -1L : excludeRequestId);
		return medication.getQuantity().subtract(used == null ? BigDecimal.ZERO : used);
	}

	@Transactional(readOnly = true)
	public Medication get(Long id) {
		return repository.findById(id)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Medicamento não encontrado: " + id));
	}

	private BigDecimal usedTotal(Long id) {
		BigDecimal used = usageRepository.sumUsed(id, -1L);
		return used == null ? BigDecimal.ZERO : used;
	}

	private void apply(Medication entity, MedicationPayload payload) {
		String name = trim(payload.name());
		if (name == null) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Informe o nome do medicamento.");
		}
		if (payload.quantity() == null || payload.quantity().signum() < 0) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Informe a quantidade comprada.");
		}
		String unit = trim(payload.unit());
		entity.setName(name);
		entity.setLaboratory(trim(payload.laboratory()));
		entity.setBatchNumber(trim(payload.batchNumber()));
		entity.setExpiryDate(payload.expiryDate());
		entity.setQuantity(payload.quantity());
		entity.setUnit(unit == null ? "un" : unit);
		entity.setPurchaseDate(payload.purchaseDate());
		entity.setPurchasePlace(trim(payload.purchasePlace()));
	}

	private static String trim(String value) {
		if (value == null || value.isBlank()) {
			return null;
		}
		return value.trim();
	}

	private MedicationPayload toPayload(Medication m, List<TransportRequestMedication> usages) {
		return toPayload(m, usages, null);
	}

	private MedicationPayload toPayload(Medication m, List<TransportRequestMedication> usages, Viewer viewer) {
		BigDecimal used = usages.stream().map(TransportRequestMedication::getQuantity).reduce(BigDecimal.ZERO, BigDecimal::add);
		List<MedicationUsagePayload> usagePayloads = usages.stream()
			.filter(u -> usageVisible(u, viewer))
			.sorted(Comparator.comparing((TransportRequestMedication u) -> u.getTransportRequest().getServiceDate(),
				Comparator.nullsFirst(Comparator.<java.time.LocalDate>naturalOrder())).reversed())
			.map(u -> new MedicationUsagePayload(
				u.getTransportRequest().getId(),
				u.getTransportRequest().getServiceDate(),
				u.getTransportRequest().getDescription(),
				u.getTransportRequest().getRequester(),
				u.getQuantity()))
			.toList();
		return new MedicationPayload(
			m.getId(),
			m.getName(),
			m.getLaboratory(),
			m.getBatchNumber(),
			m.getExpiryDate(),
			m.getQuantity(),
			m.getUnit(),
			m.getPurchaseDate(),
			m.getPurchasePlace(),
			used,
			m.getQuantity().subtract(used),
			usagePayloads
		);
	}
}
