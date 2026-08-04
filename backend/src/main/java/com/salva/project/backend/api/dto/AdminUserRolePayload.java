package com.salva.project.backend.api.dto;

import java.util.List;

public record AdminUserRolePayload(
	List<Long> roleIds
) {
}
