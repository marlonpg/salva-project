package com.salva.project.backend.config;

import java.util.EnumSet;
import java.util.Set;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.HandlerInterceptor;

import com.salva.project.backend.api.AccessService;
import com.salva.project.backend.api.AuthService;
import com.salva.project.backend.domain.Permission;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Every /api request (except the public login endpoints) needs a valid session of an active account,
 * and the permission the path requires. This is the real access control: the app only hides what the
 * server would refuse anyway. Paths not listed in {@link #required} need full Admin (deny by default).
 */
@Component
public class AuthInterceptor implements HandlerInterceptor {

	public static final String USER_EMAIL = "authenticatedEmail";
	public static final String USER_PERMISSIONS = "authenticatedPermissions";

	/** Marker: any signed-in, active account may call it. */
	private static final Set<Permission> SIGNED_IN = EnumSet.noneOf(Permission.class);

	private final AuthService authService;
	private final AccessService accessService;

	public AuthInterceptor(AuthService authService, AccessService accessService) {
		this.authService = authService;
		this.accessService = accessService;
	}

	@Override
	public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
		// CORS pre-flight requests never carry credentials
		if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
			return true;
		}

		String header = request.getHeader("Authorization");
		if (header == null || !header.startsWith("Bearer ")) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Missing bearer token");
		}

		String email = authService.validateSession(header.substring(7));
		// deactivated (or removed) accounts are logged out at their next request
		Set<Permission> permissions = accessService.permissionsFor(email)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Acesso desativado"));
		request.setAttribute(USER_EMAIL, email);
		request.setAttribute(USER_PERMISSIONS, permissions);

		// the decoded, normalised path Spring routes on (no "..", no ";params"), not the raw URI
		String path = request.getServletPath() + (request.getPathInfo() == null ? "" : request.getPathInfo());
		Set<Permission> anyOf = required(request.getMethod(), path);
		boolean allowed = anyOf == null
			? permissions.containsAll(EnumSet.allOf(Permission.class))
			: anyOf.isEmpty() || anyOf.stream().anyMatch(permissions::contains);
		if (!allowed) {
			throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Você não tem permissão para isso.");
		}
		return true;
	}

	/**
	 * Permissions accepted for a call (any one is enough); empty = any signed-in account;
	 * null = unknown path, full Admin only.
	 */
	static Set<Permission> required(String method, String path) {
		boolean read = "GET".equalsIgnoreCase(method) || "HEAD".equalsIgnoreCase(method);

		if (path.equals("/api/auth/validate") || path.equals("/api/auth/logout")) {
			return SIGNED_IN;
		}
		if (path.equals("/api/agenda/requests") && "POST".equalsIgnoreCase(method)) {
			// anyone signed in may ask for a transport; it waits for the team's approval
			return SIGNED_IN;
		}
		if (under(path, "/api/agenda/blocked") && !read) {
			// the service also requires seeing everything and the money (the manager)
			return EnumSet.of(Permission.REQUESTS_EDIT);
		}
		if (under(path, "/api/agenda")) {
			// everyone's home page; what each one sees is filtered by the service
			return read ? SIGNED_IN : null;
		}
		if (under(path, "/api/transport-requests")) {
			// the dashboard is built from the requests
			return read ? EnumSet.of(Permission.REQUESTS_VIEW, Permission.DASHBOARD_VIEW) : EnumSet.of(Permission.REQUESTS_EDIT);
		}
		if (under(path, "/api/expenses")) {
			// the dashboard shows business results only to users who may see money
			return read ? EnumSet.of(Permission.EXPENSES_VIEW, Permission.FINANCE_VIEW) : EnumSet.of(Permission.EXPENSES_EDIT);
		}
		if (under(path, "/api/medications")) {
			// requests show which medications they used; the dashboard warns about expiring stock
			return read
				? EnumSet.of(Permission.STOCK_VIEW, Permission.REQUESTS_VIEW, Permission.DASHBOARD_VIEW)
				: EnumSet.of(Permission.STOCK_EDIT);
		}
		if (under(path, "/api/people")) {
			// the request form suggests names from the directory; user managers link logins to people
			return read
				? EnumSet.of(Permission.PEOPLE_VIEW, Permission.REQUESTS_VIEW, Permission.USERS_MANAGE)
				: EnumSet.of(Permission.PEOPLE_EDIT);
		}
		if (under(path, "/api/statuses")) {
			// status names/colors are needed wherever requests are shown
			return read ? SIGNED_IN : EnumSet.of(Permission.STATUSES_EDIT);
		}
		if (under(path, "/api/admin/backups")) {
			return EnumSet.of(Permission.BACKUPS_MANAGE);
		}
		if (under(path, "/api/admin/login-requests") || under(path, "/api/admin/users") || under(path, "/api/admin/roles")) {
			return EnumSet.of(Permission.USERS_MANAGE);
		}
		if (under(path, "/api/agreements")) {
			return EnumSet.of(Permission.AGREEMENTS_GENERATE);
		}
		if (under(path, "/api/invoices")) {
			return EnumSet.of(Permission.INVOICES_MANAGE);
		}
		if (under(path, "/api/notifications")) {
			return EnumSet.of(Permission.NOTIFICATIONS_MANAGE);
		}
		if (under(path, "/api/import")) {
			return EnumSet.of(Permission.IMPORT_SHEET);
		}
		return null;
	}

	private static boolean under(String path, String base) {
		return path.equals(base) || path.startsWith(base + "/");
	}
}
