package com.salva.project.backend.api.dto;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

/**
 * One transport on the Agenda: what, when and where, never money. Team names are shown only to
 * the staff (people who may open requests); clients see just their own trips.
 */
public record AgendaItemPayload(
	Long id,
	LocalDate serviceDate,
	LocalTime serviceTime,
	String status,
	String description,
	String patientName,
	String patientSpecies,
	String pickupAddress,
	String destinationAddress,
	String requester,
	String contact,
	List<String> team,
	boolean mine,
	String approval,
	String approvalNote
) {
}
