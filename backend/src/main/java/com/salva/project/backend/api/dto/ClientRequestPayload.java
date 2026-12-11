package com.salva.project.backend.api.dto;

import java.time.LocalDate;
import java.time.LocalTime;

/** What a client fills in to ask for a transport. The time is a preference, confirmed by the team. */
public record ClientRequestPayload(
	LocalDate serviceDate,
	LocalTime serviceTime,
	String pickupAddress,
	String destinationAddress,
	String patientName,
	String patientSpecies,
	String contact,
	String notes
) {
}
