package com.salva.project.backend.api.dto;

import java.math.BigDecimal;
import java.util.UUID;

import com.salva.project.backend.domain.Role;

/** personId is output only: the server links the line to a person by name. */
public record TransportRequestTeamPayload(
	UUID id,
	String personName,
	Role role,
	BigDecimal amount,
	Long personId
) {
}
