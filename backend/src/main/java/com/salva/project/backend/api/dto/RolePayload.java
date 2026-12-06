package com.salva.project.backend.api.dto;

import java.util.List;

import com.salva.project.backend.domain.Permission;

public record RolePayload(
	Long id,
	String name,
	String description,
	Boolean systemRole,
	Boolean defaultRole,
	List<Permission> permissions,
	Long userCount
) {
}
