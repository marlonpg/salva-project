package com.salva.project.backend.config;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.EnumSet;
import java.util.Set;

import org.junit.jupiter.api.Test;

import com.salva.project.backend.domain.Permission;

/** Which permission each API call needs. Unknown paths must be Admin-only. */
class AuthInterceptorRulesTest {

	private static boolean allowed(Set<Permission> granted, String method, String path) {
		Set<Permission> anyOf = AuthInterceptor.required(method, path);
		if (anyOf == null) {
			return granted.containsAll(EnumSet.allOf(Permission.class));
		}
		return anyOf.isEmpty() || anyOf.stream().anyMatch(granted::contains);
	}

	private static final Set<Permission> NONE = EnumSet.noneOf(Permission.class);
	private static final Set<Permission> DRIVER = EnumSet.of(Permission.REQUESTS_VIEW);
	private static final Set<Permission> TEAM = EnumSet.of(Permission.DASHBOARD_VIEW, Permission.REQUESTS_VIEW,
		Permission.REQUESTS_EDIT, Permission.EXPENSES_VIEW, Permission.EXPENSES_EDIT, Permission.STOCK_VIEW,
		Permission.STOCK_EDIT, Permission.PEOPLE_VIEW, Permission.PEOPLE_EDIT, Permission.STATUSES_EDIT);
	private static final Set<Permission> ALL = EnumSet.allOf(Permission.class);

	@Test
	void unknownPathsNeedFullAdmin() {
		assertNull(AuthInterceptor.required("GET", "/api/something-new"));
		assertNull(AuthInterceptor.required("GET", "/api/admin-ish"));
		assertFalse(allowed(TEAM, "GET", "/api/something-new"));
		assertTrue(allowed(ALL, "GET", "/api/something-new"));
	}

	@Test
	void noPermissionsOnlyReachesSessionAndStatusLabels() {
		assertTrue(allowed(NONE, "GET", "/api/auth/validate"));
		assertTrue(allowed(NONE, "POST", "/api/auth/logout"));
		assertTrue(allowed(NONE, "GET", "/api/statuses"));
		assertTrue(allowed(NONE, "GET", "/api/agenda"));
		assertFalse(allowed(NONE, "POST", "/api/agenda"));
		assertTrue(allowed(NONE, "POST", "/api/agenda/requests"));
		assertTrue(allowed(NONE, "GET", "/api/agenda/blocked"));
		assertFalse(allowed(NONE, "PUT", "/api/agenda/blocked/2026-12-25"));
		assertFalse(allowed(NONE, "DELETE", "/api/agenda/blocked/2026-12-25"));
		assertFalse(allowed(NONE, "GET", "/api/transport-requests/pending"));
		assertFalse(allowed(NONE, "POST", "/api/transport-requests/1/approve"));
		assertFalse(allowed(NONE, "GET", "/api/transport-requests"));
		assertFalse(allowed(NONE, "GET", "/api/expenses"));
		assertFalse(allowed(NONE, "GET", "/api/people"));
		assertFalse(allowed(NONE, "GET", "/api/medications"));
		assertFalse(allowed(NONE, "PUT", "/api/statuses/1"));
	}

	@Test
	void viewOnlyCannotWrite() {
		assertTrue(allowed(DRIVER, "GET", "/api/transport-requests"));
		assertTrue(allowed(DRIVER, "GET", "/api/transport-requests/5"));
		assertFalse(allowed(DRIVER, "POST", "/api/transport-requests"));
		assertFalse(allowed(DRIVER, "PUT", "/api/transport-requests/5"));
		assertFalse(allowed(DRIVER, "DELETE", "/api/transport-requests/5"));
		assertFalse(allowed(DRIVER, "GET", "/api/expenses"));
		assertFalse(allowed(DRIVER, "PUT", "/api/people/1"));
	}

	@Test
	void adminAreasNeedTheirOwnPermissions() {
		for (String path : new String[] {"/api/admin/users", "/api/admin/users/3", "/api/admin/roles",
				"/api/admin/login-requests", "/api/admin/login-requests/history", "/api/admin/backups", "/api/import/sheet"}) {
			assertFalse(allowed(TEAM, "GET", path), path);
			assertFalse(allowed(TEAM, "POST", path), path);
			assertTrue(allowed(ALL, "GET", path), path);
		}
		assertEquals(EnumSet.of(Permission.BACKUPS_MANAGE), AuthInterceptor.required("GET", "/api/admin/backups"));
		assertTrue(allowed(EnumSet.of(Permission.USERS_MANAGE), "PUT", "/api/admin/roles/2"));
		assertFalse(allowed(EnumSet.of(Permission.USERS_MANAGE), "GET", "/api/admin/backups"));
	}

	@Test
	void agreementsNeedTheirOwnPermission() {
		Set<Permission> termsOnly = EnumSet.of(Permission.AGREEMENTS_GENERATE);
		assertTrue(allowed(termsOnly, "POST", "/api/agreements/pdf"));
		assertTrue(allowed(termsOnly, "GET", "/api/agreements/status"));
		assertFalse(allowed(termsOnly, "GET", "/api/transport-requests"));
		assertFalse(allowed(EnumSet.of(Permission.REQUESTS_EDIT), "POST", "/api/agreements/pdf"));
	}

	@Test
	void expensesNeedMoneyNotJustThePainel() {
		assertFalse(allowed(EnumSet.of(Permission.DASHBOARD_VIEW), "GET", "/api/expenses"));
		assertTrue(allowed(EnumSet.of(Permission.DASHBOARD_VIEW, Permission.FINANCE_VIEW), "GET", "/api/expenses"));
		assertTrue(allowed(EnumSet.of(Permission.EXPENSES_VIEW), "GET", "/api/expenses"));
	}

	@Test
	void invoicesAndNotificationsAreSeparatePermissions() {
		Set<Permission> invoices = EnumSet.of(Permission.INVOICES_MANAGE);
		assertTrue(allowed(invoices, "GET", "/api/invoices"));
		assertTrue(allowed(invoices, "POST", "/api/invoices/prepare"));
		assertFalse(allowed(invoices, "POST", "/api/notifications/1/send"));
		assertTrue(allowed(EnumSet.of(Permission.NOTIFICATIONS_MANAGE), "POST", "/api/notifications/1/send"));
		assertFalse(allowed(EnumSet.of(Permission.REQUESTS_EDIT), "GET", "/api/invoices"));
	}

	@Test
	void prefixesDoNotLeakIntoSimilarNames() {
		// "/api/people-export" is not "/api/people"
		assertNull(AuthInterceptor.required("GET", "/api/people-export"));
		assertNull(AuthInterceptor.required("GET", "/api/admin/usersx"));
	}
}
