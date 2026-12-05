package com.salva.project.backend.api.dto;

import java.math.BigDecimal;
import java.time.LocalDate;

/** One transport that used a medication. */
public record MedicationUsagePayload(
	Long requestId,
	LocalDate serviceDate,
	String description,
	String requester,
	BigDecimal quantity
) {
}
