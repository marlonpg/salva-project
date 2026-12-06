package com.salva.project.backend.api.dto;

import java.util.List;

import com.salva.project.backend.domain.Permission;

/** The signed-in user: what the app needs to decide which pages and buttons to show. */
public record MePayload(
	boolean valid,
	String email,
	boolean admin,
	String roleName,
	Long personId,
	String personName,
	List<Permission> permissions
) {
}
