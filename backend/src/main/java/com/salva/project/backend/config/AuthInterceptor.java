package com.salva.project.backend.config;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.HandlerInterceptor;

import com.salva.project.backend.api.AuthService;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Requires a valid session for every /api request except the public login endpoints,
 * and an admin session for admin-only paths. The authenticated email is exposed as the
 * request attribute {@link #USER_EMAIL}.
 */
@Component
public class AuthInterceptor implements HandlerInterceptor {

	public static final String USER_EMAIL = "authenticatedEmail";

	private final AuthService authService;

	public AuthInterceptor(AuthService authService) {
		this.authService = authService;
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
		request.setAttribute(USER_EMAIL, email);

		String path = request.getRequestURI();
		boolean adminOnly = path.startsWith("/api/admin/") || path.startsWith("/api/import/");
		if (adminOnly && !authService.isAdmin(email)) {
			throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Admin access required");
		}
		return true;
	}
}
