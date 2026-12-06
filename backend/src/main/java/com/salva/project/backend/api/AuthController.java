package com.salva.project.backend.api;

import com.salva.project.backend.api.dto.MePayload;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.salva.project.backend.api.dto.AccessCodeVerifyPayload;
import com.salva.project.backend.api.dto.LoginRequestCreatePayload;
import com.salva.project.backend.api.dto.LoginRequestDTO;
import com.salva.project.backend.api.dto.SessionPayload;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

	private final AuthService authService;
	private final AccessService accessService;

	public AuthController(AuthService authService, AccessService accessService) {
		this.authService = authService;
		this.accessService = accessService;
	}

	@PostMapping("/request")
	public LoginRequestDTO requestLoginAccess(@RequestBody LoginRequestCreatePayload payload) {
		return authService.requestLoginAccess(payload);
	}

	@PostMapping("/verify-code")
	public SessionPayload verifyCode(@RequestBody AccessCodeVerifyPayload payload) {
		return authService.verifyAccessCode(payload);
	}

	@PostMapping("/logout")
	public ResponseEntity<Void> logout(@RequestHeader("Authorization") String authHeader) {
		String token = extractTokenFromHeader(authHeader);
		authService.logout(token);
		return ResponseEntity.noContent().build();
	}

	@GetMapping("/validate")
	public MePayload validate(@RequestHeader("Authorization") String authHeader) {
		String token = extractTokenFromHeader(authHeader);
		String email = authService.validateSession(token);
		return accessService.me(email);
	}

	private String extractTokenFromHeader(String authHeader) {
		if (authHeader == null || !authHeader.startsWith("Bearer ")) {
			throw new IllegalArgumentException("Invalid authorization header");
		}
		return authHeader.substring(7);
	}

}
