package com.salva.project.backend.api.dto;

import java.time.Instant;

public record PersonPayload(
	Long id,
	String name,
	String document,
	String email,
	String phone,
	String pixKey,
	String notes,
	Boolean active,
	Instant createdAt
) {
}
