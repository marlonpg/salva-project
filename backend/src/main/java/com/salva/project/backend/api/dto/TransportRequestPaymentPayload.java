package com.salva.project.backend.api.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

import com.salva.project.backend.domain.PaymentMethod;

public record TransportRequestPaymentPayload(
	UUID id,
	LocalDate paidOn,
	BigDecimal amount,
	PaymentMethod method,
	String note
) {
}
