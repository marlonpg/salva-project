package com.salva.project.backend.api.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

/** requesterPersonId is output only: the server links the requester to a person by name. */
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
	List<TransportRequestMedicationPayload> medications,
	Long requesterPersonId,
	List<TransportRequestPaymentPayload> payments,
	LocalTime serviceTime,
	String pickupAddress,
	String destinationAddress,
	String patientName,
	String patientSpecies,
	String contact,
	/** PENDING / REJECTED for a client's request; null for a normal, scheduled transport. */
	String approval,
	String approvalNote,
	/** When the team was paid for this transport; null = still to pay. */
	LocalDate teamPaidOn
) {
}
