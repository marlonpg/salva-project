package com.salva.project.backend.api;

import java.util.Set;

import com.salva.project.backend.domain.Permission;

/**
 * Who is asking: their permissions and the person they are in the directory. Decides which
 * transports they see and whether money is shown (see {@link RequestVisibility}).
 */
public record Viewer(String email, Set<Permission> permissions, Long personId) {

	/** Sees every transport; otherwise only the ones they take part in. */
	public boolean seesAll() {
		return permissions.contains(Permission.REQUESTS_VIEW_ALL);
	}

	/** Sees values, payments and everyone's share. */
	public boolean seesFinance() {
		return permissions.contains(Permission.FINANCE_VIEW);
	}

	/** Works with the requests (staff); without it, a client who sees only their own upcoming trips. */
	public boolean staff() {
		return permissions.contains(Permission.REQUESTS_VIEW);
	}

	/** May change the team, values, payments and requester (not just their own trip's details). */
	public boolean editsEverything() {
		return seesAll() && seesFinance();
	}
}
