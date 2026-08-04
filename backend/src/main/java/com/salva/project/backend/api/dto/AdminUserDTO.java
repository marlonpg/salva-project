package com.salva.project.backend.api.dto;

import java.time.Instant;
import java.util.List;

public record AdminUserDTO(
	Long id,
	String email,
	String fullName,
	Boolean isActive,
	List<AdminRoleDTO> roles,
	Instant createdAt,
	Instant updatedAt
) {
}
