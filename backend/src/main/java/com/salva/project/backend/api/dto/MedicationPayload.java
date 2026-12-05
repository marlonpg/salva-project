package com.salva.project.backend.api.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** usedQuantity, availableQuantity and usages are read-only, computed from transport requests. */
public record MedicationPayload(
	Long id,
	String name,
	String laboratory,
	String batchNumber,
	LocalDate expiryDate,
	BigDecimal quantity,
	String unit,
	LocalDate purchaseDate,
	String purchasePlace,
	BigDecimal usedQuantity,
	BigDecimal availableQuantity,
	List<MedicationUsagePayload> usages
) {
}
