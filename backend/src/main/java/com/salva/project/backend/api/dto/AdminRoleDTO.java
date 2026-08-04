package com.salva.project.backend.api.dto;

import java.time.Instant;
import java.util.List;

public record AdminRoleDTO(
	Long id,
	String name,
	String description,
	List<AdminProductDTO> products,
	Instant createdAt,
	Instant updatedAt
) {
}
