package com.salva.project.backend.api.dto;

public record AdminUserPayload(
	String email,
	String fullName,
	Boolean isActive
) {
}
