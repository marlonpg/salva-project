package com.salva.project.backend.api.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public record TransportRequestPayload(
	Long id,
	String status,
	String description,
	String requester,
	String requesterIdNumber,
	String requesterEmail,
	LocalDate serviceDate,
	Instant createdAt,
	Instant updatedAt,
	BigDecimal amount,
	BigDecimal tax,
	BigDecimal extraCost,
	List<TransportRequestTeamPayload> team,
	List<TransportRequestMedicationPayload> medications
) {
}
