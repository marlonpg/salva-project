package com.salva.project.backend.api.dto;

import java.time.Instant;

public record AdminProductDTO(
	Long id,
	String name,
	String description,
	Instant createdAt,
	Instant updatedAt
) {
}
