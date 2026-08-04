package com.salva.project.backend.api.dto;

import java.util.List;

public record AdminRolePayload(
	String name,
	String description,
	List<Long> productIds
) {
}
