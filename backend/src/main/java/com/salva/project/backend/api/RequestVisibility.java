package com.salva.project.backend.api;

import java.time.LocalDate;
import java.util.List;
import java.util.Objects;

import com.salva.project.backend.api.dto.AgendaItemPayload;
import com.salva.project.backend.api.dto.TransportRequestPayload;
import com.salva.project.backend.api.dto.TransportRequestTeamPayload;

/**
 * Which transports a user sees and what of them. Applied on the server to every response, so
 * hiding is real (not just in the screen).
 */
public final class RequestVisibility {

	private RequestVisibility() {
	}

	/** The viewer takes part in it: on the team, or the one who asked for it. */
	public static boolean isOwn(TransportRequestPayload request, Long personId) {
		if (personId == null) {
			return false;
		}
		return personId.equals(request.requesterPersonId())
			|| request.team().stream().anyMatch(member -> personId.equals(member.personId()));
	}

	public static boolean visible(TransportRequestPayload request, Viewer viewer) {
		return viewer.seesAll() || isOwn(request, viewer.personId());
	}

	/** Without FINANCE_VIEW: no values or payments, and only the viewer's own share of the team. */
	public static TransportRequestPayload redact(TransportRequestPayload r, Viewer viewer) {
		if (viewer.seesFinance()) {
			return r;
		}
		List<TransportRequestTeamPayload> team = r.team().stream()
			.map(m -> Objects.equals(m.personId(), viewer.personId()) && viewer.personId() != null
				? m
				: new TransportRequestTeamPayload(m.id(), m.personName(), m.role(), null, m.personId()))
			.toList();
		return new TransportRequestPayload(r.id(), r.status(), r.description(), r.requester(), r.requesterIdNumber(),
			r.requesterEmail(), r.serviceDate(), r.createdAt(), r.updatedAt(), null, null, null, team, r.medications(),
			r.requesterPersonId(), List.of(), r.serviceTime(), r.pickupAddress(), r.destinationAddress(), r.patientName(),
			r.patientSpecies(), r.contact(), r.approval(), r.approvalNote(), r.teamPaidOn());
	}

	/** Clients have no history on the Agenda: their range never starts before today. */
	public static LocalDate agendaStart(LocalDate from, LocalDate today, Viewer viewer) {
		return !viewer.staff() && from.isBefore(today) ? today : from;
	}

	/** The Agenda's view of a visible transport: no values, and team names for the staff only. */
	public static AgendaItemPayload agendaItem(TransportRequestPayload r, Viewer viewer) {
		List<String> team = viewer.staff()
			? r.team().stream().map(TransportRequestTeamPayload::personName).toList()
			: List.of();
		return new AgendaItemPayload(r.id(), r.serviceDate(), r.serviceTime(), r.status(), r.description(),
			r.patientName(), r.patientSpecies(), r.pickupAddress(), r.destinationAddress(), r.requester(),
			r.contact(), team, isOwn(r, viewer.personId()), r.approval(), r.approvalNote());
	}
}
