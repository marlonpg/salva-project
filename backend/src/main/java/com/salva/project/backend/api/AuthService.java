package com.salva.project.backend.api;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.salva.project.backend.api.dto.AccessCodeVerifyPayload;
import com.salva.project.backend.api.dto.LoginRequestCreatePayload;
import com.salva.project.backend.api.dto.LoginRequestDTO;
import com.salva.project.backend.api.dto.SessionPayload;
import com.salva.project.backend.domain.AccessCode;
import com.salva.project.backend.domain.LoginRequest;
import com.salva.project.backend.domain.LoginRequestStatus;
import com.salva.project.backend.domain.SessionToken;
import com.salva.project.backend.repository.AccessCodeRepository;
import com.salva.project.backend.repository.LoginRequestRepository;
import com.salva.project.backend.repository.SessionTokenRepository;

@Service
public class AuthService {

	private final LoginRequestRepository loginRequestRepo;
	private final AccessCodeRepository accessCodeRepo;
	private final SessionTokenRepository sessionTokenRepo;
	private final JwtTokenProvider jwtProvider;
	private final EmailService emailService;

	@Value("${app.admin.emails:}")
	private String adminEmailsConfig;

	private static final SecureRandom RANDOM = new SecureRandom();
	private static final int MAX_FAILED_ATTEMPTS = 5;
	private static final Duration LOCKOUT_WINDOW = Duration.ofMinutes(15);

	/** Failed verification timestamps per email; guards the 6-digit code against brute force. */
	private final Map<String, Deque<Instant>> failedAttempts = new ConcurrentHashMap<>();

	public AuthService(
		LoginRequestRepository loginRequestRepo,
		AccessCodeRepository accessCodeRepo,
		SessionTokenRepository sessionTokenRepo,
		JwtTokenProvider jwtProvider,
		EmailService emailService
	) {
		this.loginRequestRepo = loginRequestRepo;
		this.accessCodeRepo = accessCodeRepo;
		this.sessionTokenRepo = sessionTokenRepo;
		this.jwtProvider = jwtProvider;
		this.emailService = emailService;
	}

	@Transactional
	public LoginRequestDTO requestLoginAccess(LoginRequestCreatePayload payload) {
		String email = payload.email().trim().toLowerCase();

		var existing = loginRequestRepo.findByEmail(email);
		if (existing.isPresent()) {
			LoginRequest request = existing.get();
			// if (request.getStatus() == LoginRequestStatus.PENDING) {
			// 	throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Login request already pending");
			// }
			request.setStatus(LoginRequestStatus.PENDING);
			request.setRequestedAt(Instant.now());
			request.setApprovedAt(null);
			request.setApprovedBy(null);
			request = loginRequestRepo.save(request);

			if (isAdmin(email)) {
				approveAndSendCode(request);
			}
			return toDTO(request);
		}

		LoginRequest request = new LoginRequest(email);
		request = loginRequestRepo.save(request);

		if (isAdmin(email)) {
			approveAndSendCode(request);
		}

		return toDTO(request);
	}

	private void approveAndSendCode(LoginRequest request) {
		String code = generateAccessCode();
		Instant expiresAt = Instant.now().plus(5, ChronoUnit.MINUTES);

		AccessCode accessCode = new AccessCode(request.getId(), code, expiresAt);
		accessCodeRepo.save(accessCode);

		request.setStatus(LoginRequestStatus.APPROVED);
		request.setApprovedAt(Instant.now());
		request.setApprovedBy(request.getEmail());
		loginRequestRepo.save(request);

		emailService.sendAccessCode(request.getEmail(), code);
	}

	@Transactional
	public void approveLoginRequest(Long requestId, String adminEmail) {
		if (!isAdmin(adminEmail)) {
			throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only admins can approve login requests");
		}

		LoginRequest request = loginRequestRepo.findById(requestId)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Login request not found"));

		if (request.getStatus() != LoginRequestStatus.PENDING) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Only pending requests can be approved");
		}

		String code = generateAccessCode();
		Instant expiresAt = Instant.now().plus(5, ChronoUnit.MINUTES);

		AccessCode accessCode = new AccessCode(request.getId(), code, expiresAt);
		accessCodeRepo.save(accessCode);

		request.setStatus(LoginRequestStatus.APPROVED);
		request.setApprovedAt(Instant.now());
		request.setApprovedBy(adminEmail);
		loginRequestRepo.save(request);

		emailService.sendAccessCode(request.getEmail(), code);
	}

	@Transactional
	public void rejectLoginRequest(Long requestId) {
		LoginRequest request = loginRequestRepo.findById(requestId)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Login request not found"));

		if (request.getStatus() != LoginRequestStatus.PENDING) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Only pending requests can be rejected");
		}

		request.setStatus(LoginRequestStatus.REJECTED);
		loginRequestRepo.save(request);
	}

	@Transactional
	public SessionPayload verifyAccessCode(AccessCodeVerifyPayload payload) {
		String email = payload.email().trim().toLowerCase();
		String code = payload.code().trim();

		assertNotLockedOut(email);

		// Only the latest code issued to THIS email is accepted; every failure path looks the same.
		AccessCode accessCode = loginRequestRepo.findByEmail(email)
			.flatMap(request -> accessCodeRepo.findLatestByLoginRequestId(request.getId()))
			.filter(candidate -> candidate.getUsedAt() == null)
			.filter(candidate -> candidate.getExpiresAt().isAfter(Instant.now()))
			.filter(candidate -> MessageDigest.isEqual(
				candidate.getCode().getBytes(StandardCharsets.UTF_8),
				code.getBytes(StandardCharsets.UTF_8)))
			.orElse(null);

		if (accessCode == null) {
			recordFailedAttempt(email);
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid or expired code");
		}
		failedAttempts.remove(email);

		Instant expiresAt = Instant.now().plus(30, ChronoUnit.DAYS);
		String jwtToken = jwtProvider.generateToken(email, expiresAt);

		SessionToken sessionToken = new SessionToken(email, jwtToken, expiresAt);
		sessionTokenRepo.save(sessionToken);

		accessCode.setUsedAt(Instant.now());
		accessCodeRepo.save(accessCode);

		Long expiresIn = ChronoUnit.SECONDS.between(Instant.now(), expiresAt);

		return new SessionPayload(jwtToken, expiresIn, email);
	}

	@Transactional(readOnly = true)
	public String validateSession(String jwtToken) {
		if (!jwtProvider.isTokenValid(jwtToken)) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid token");
		}

		sessionTokenRepo.findByJwtToken(jwtToken)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Session not found"));

		String email = jwtProvider.extractEmail(jwtToken);
		if (email == null) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Token does not contain email");
		}

		return email;
	}

	@Transactional
	public void logout(String jwtToken) {
		sessionTokenRepo.findByJwtToken(jwtToken).ifPresent(sessionTokenRepo::delete);
	}

	private void assertNotLockedOut(String email) {
		Deque<Instant> attempts = failedAttempts.get(email);
		if (attempts == null) {
			return;
		}
		synchronized (attempts) {
			Instant windowStart = Instant.now().minus(LOCKOUT_WINDOW);
			while (!attempts.isEmpty() && attempts.peekFirst().isBefore(windowStart)) {
				attempts.pollFirst();
			}
			if (attempts.size() >= MAX_FAILED_ATTEMPTS) {
				throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
					"Too many attempts. Try again in a few minutes.");
			}
		}
	}

	private void recordFailedAttempt(String email) {
		Deque<Instant> attempts = failedAttempts.computeIfAbsent(email, key -> new ArrayDeque<>());
		synchronized (attempts) {
			attempts.addLast(Instant.now());
		}
	}

	private String generateAccessCode() {
		int code = 100000 + RANDOM.nextInt(900000);
		return String.valueOf(code);
	}

	public boolean isAdmin(String email) {
		if (adminEmailsConfig == null || adminEmailsConfig.trim().isEmpty()) {
			return false;
		}
		String[] admins = adminEmailsConfig.split(",");
		for (String admin : admins) {
			if (admin.trim().equalsIgnoreCase(email)) {
				return true;
			}
		}
		return false;
	}

	private LoginRequestDTO toDTO(LoginRequest request) {
		return new LoginRequestDTO(
			request.getId(),
			request.getEmail(),
			request.getStatus().toString(),
			request.getRequestedAt(),
			request.getApprovedAt(),
			request.getApprovedBy(),
			null
		);
	}
}
