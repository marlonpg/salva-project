package com.salva.project.backend.api.dto;

import java.util.List;

import com.salva.project.backend.domain.StatusKind;

/** usageCount is read-only: how many requests currently have this status. */
public record RequestStatusPayload(
	Long id,
	String code,
	String label,
	StatusKind kind,
	String tone,
	Integer sortOrder,
	Boolean active,
	List<String> importAliases,
	Long usageCount
) {
}
