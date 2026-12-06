package com.salva.project.backend.api.dto;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import com.salva.project.backend.domain.Permission;

/**
 * A login account as the Users screen shows it. `overrides` are the per-user exceptions
 * (true = granted on top of the role, false = removed); `permissions` is the effective result.
 * `serverAdmin` = listed in app.admin.emails: always Admin, cannot be changed in the app.
 */
public record UserPayload(
	Long id,
	String email,
	Boolean active,
	Long roleId,
	String roleName,
	Map<Permission, Boolean> overrides,
	List<Permission> permissions,
	Long personId,
	String personName,
	Instant createdAt,
	Instant lastLoginAt,
	Boolean serverAdmin
) {
}
