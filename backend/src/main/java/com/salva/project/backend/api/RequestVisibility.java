package com.salva.project.backend.api;

import java.util.List;
import java.util.Objects;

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
			r.requesterPersonId(), List.of());
	}
}
