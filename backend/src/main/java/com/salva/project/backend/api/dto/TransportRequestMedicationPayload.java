package com.salva.project.backend.api.dto;

import java.math.BigDecimal;
import java.util.UUID;

/** medicationName and unit are read-only (filled in by the server). */
public record TransportRequestMedicationPayload(
	UUID id,
	Long medicationId,
	String medicationName,
	String unit,
	BigDecimal quantity
) {
}
