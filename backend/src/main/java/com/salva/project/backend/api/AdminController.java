package com.salva.project.backend.api;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.salva.project.backend.api.dto.AdminProductDTO;
import com.salva.project.backend.api.dto.AdminProductPayload;
import com.salva.project.backend.api.dto.AdminRoleDTO;
import com.salva.project.backend.api.dto.AdminRolePayload;
import com.salva.project.backend.api.dto.AdminUserDTO;
import com.salva.project.backend.api.dto.AdminUserPayload;
import com.salva.project.backend.api.dto.AdminUserRolePayload;
import com.salva.project.backend.api.dto.LoginRequestDTO;
import com.salva.project.backend.domain.LoginRequestStatus;
import com.salva.project.backend.repository.AccessCodeRepository;
import com.salva.project.backend.repository.LoginRequestRepository;

@RestController
@RequestMapping("/api/admin")
public class AdminController {

	private final AuthService authService;
	private final LoginRequestRepository loginRequestRepo;
	private final AccessCodeRepository accessCodeRepo;
	private final AdminUserService adminUserService;
	private final AdminProductService adminProductService;
	private final AdminRoleService adminRoleService;

	public AdminController(
		AuthService authService,
		LoginRequestRepository loginRequestRepo,
		AccessCodeRepository accessCodeRepo,
		AdminUserService adminUserService,
		AdminProductService adminProductService,
		AdminRoleService adminRoleService
	) {
		this.authService = authService;
		this.loginRequestRepo = loginRequestRepo;
		this.accessCodeRepo = accessCodeRepo;
		this.adminUserService = adminUserService;
		this.adminProductService = adminProductService;
		this.adminRoleService = adminRoleService;
	}

	@GetMapping("/login-requests")
	public ResponseEntity<List<LoginRequestDTO>> getPendingRequests(
		@RequestHeader("Authorization") String authHeader
	) {
		String adminEmail = extractEmailFromAuth(authHeader);

		List<LoginRequestDTO> requests = loginRequestRepo.findByStatus(LoginRequestStatus.PENDING)
			.stream()
			.map(this::toDTO)
			.toList();

		return ResponseEntity.ok(requests);
	}

	@GetMapping("/login-requests/history")
	public ResponseEntity<List<LoginRequestDTO>> getRequestHistory(
		@RequestHeader("Authorization") String authHeader
	) {
		String adminEmail = extractEmailFromAuth(authHeader);

		List<LoginRequestDTO> requests = loginRequestRepo.findAll()
			.stream()
			.map(this::toDTO)
			.toList();

		return ResponseEntity.ok(requests);
	}

	@PostMapping("/login-requests/{id}/approve")
	public ResponseEntity<Void> approveRequest(
		@PathVariable Long id,
		@RequestHeader("Authorization") String authHeader
	) {
		String adminEmail = extractEmailFromAuth(authHeader);
		authService.approveLoginRequest(id, adminEmail);
		return ResponseEntity.noContent().build();
	}

	@PostMapping("/login-requests/{id}/reject")
	public ResponseEntity<Void> rejectRequest(
		@PathVariable Long id,
		@RequestHeader("Authorization") String authHeader
	) {
		String adminEmail = extractEmailFromAuth(authHeader);
		authService.rejectLoginRequest(id);
		return ResponseEntity.noContent().build();
	}

	// USERS
	@GetMapping("/users")
	public ResponseEntity<List<AdminUserDTO>> getAllUsers(
		@RequestHeader("Authorization") String authHeader
	) {
		extractEmailFromAuth(authHeader);
		return ResponseEntity.ok(adminUserService.getAllUsers());
	}

	@GetMapping("/users/{id}")
	public ResponseEntity<AdminUserDTO> getUserById(
		@PathVariable Long id,
		@RequestHeader("Authorization") String authHeader
	) {
		extractEmailFromAuth(authHeader);
		return ResponseEntity.ok(adminUserService.getUserById(id));
	}

	@PostMapping("/users")
	public ResponseEntity<AdminUserDTO> createUser(
		@RequestBody AdminUserPayload payload,
		@RequestHeader("Authorization") String authHeader
	) {
		extractEmailFromAuth(authHeader);
		return ResponseEntity.status(HttpStatus.CREATED).body(adminUserService.createUser(payload));
	}

	@PutMapping("/users/{id}")
	public ResponseEntity<AdminUserDTO> updateUser(
		@PathVariable Long id,
		@RequestBody AdminUserPayload payload,
		@RequestHeader("Authorization") String authHeader
	) {
		extractEmailFromAuth(authHeader);
		return ResponseEntity.ok(adminUserService.updateUser(id, payload));
	}

	@DeleteMapping("/users/{id}")
	public ResponseEntity<Void> deleteUser(
		@PathVariable Long id,
		@RequestHeader("Authorization") String authHeader
	) {
		extractEmailFromAuth(authHeader);
		adminUserService.deleteUser(id);
		return ResponseEntity.noContent().build();
	}

	@PutMapping("/users/{id}/roles")
	public ResponseEntity<AdminUserDTO> assignRoles(
		@PathVariable Long id,
		@RequestBody AdminUserRolePayload payload,
		@RequestHeader("Authorization") String authHeader
	) {
		extractEmailFromAuth(authHeader);
		return ResponseEntity.ok(adminUserService.assignRoles(id, payload));
	}

	// PRODUCTS
	@GetMapping("/products")
	public ResponseEntity<List<AdminProductDTO>> getAllProducts(
		@RequestHeader("Authorization") String authHeader
	) {
		extractEmailFromAuth(authHeader);
		return ResponseEntity.ok(adminProductService.getAllProducts());
	}

	@GetMapping("/products/{id}")
	public ResponseEntity<AdminProductDTO> getProductById(
		@PathVariable Long id,
		@RequestHeader("Authorization") String authHeader
	) {
		extractEmailFromAuth(authHeader);
		return ResponseEntity.ok(adminProductService.getProductById(id));
	}

	@PostMapping("/products")
	public ResponseEntity<AdminProductDTO> createProduct(
		@RequestBody AdminProductPayload payload,
		@RequestHeader("Authorization") String authHeader
	) {
		extractEmailFromAuth(authHeader);
		return ResponseEntity.status(HttpStatus.CREATED).body(adminProductService.createProduct(payload));
	}

	@PutMapping("/products/{id}")
	public ResponseEntity<AdminProductDTO> updateProduct(
		@PathVariable Long id,
		@RequestBody AdminProductPayload payload,
		@RequestHeader("Authorization") String authHeader
	) {
		extractEmailFromAuth(authHeader);
		return ResponseEntity.ok(adminProductService.updateProduct(id, payload));
	}

	@DeleteMapping("/products/{id}")
	public ResponseEntity<Void> deleteProduct(
		@PathVariable Long id,
		@RequestHeader("Authorization") String authHeader
	) {
		extractEmailFromAuth(authHeader);
		adminProductService.deleteProduct(id);
		return ResponseEntity.noContent().build();
	}

	// ROLES
	@GetMapping("/roles")
	public ResponseEntity<List<AdminRoleDTO>> getAllRoles(
		@RequestHeader("Authorization") String authHeader
	) {
		extractEmailFromAuth(authHeader);
		return ResponseEntity.ok(adminRoleService.getAllRoles());
	}

	@GetMapping("/roles/{id}")
	public ResponseEntity<AdminRoleDTO> getRoleById(
		@PathVariable Long id,
		@RequestHeader("Authorization") String authHeader
	) {
		extractEmailFromAuth(authHeader);
		return ResponseEntity.ok(adminRoleService.getRoleById(id));
	}

	@PostMapping("/roles")
	public ResponseEntity<AdminRoleDTO> createRole(
		@RequestBody AdminRolePayload payload,
		@RequestHeader("Authorization") String authHeader
	) {
		extractEmailFromAuth(authHeader);
		return ResponseEntity.status(HttpStatus.CREATED).body(adminRoleService.createRole(payload));
	}

	@PutMapping("/roles/{id}")
	public ResponseEntity<AdminRoleDTO> updateRole(
		@PathVariable Long id,
		@RequestBody AdminRolePayload payload,
		@RequestHeader("Authorization") String authHeader
	) {
		extractEmailFromAuth(authHeader);
		return ResponseEntity.ok(adminRoleService.updateRole(id, payload));
	}

	@DeleteMapping("/roles/{id}")
	public ResponseEntity<Void> deleteRole(
		@PathVariable Long id,
		@RequestHeader("Authorization") String authHeader
	) {
		extractEmailFromAuth(authHeader);
		adminRoleService.deleteRole(id);
		return ResponseEntity.noContent().build();
	}

	private String extractEmailFromAuth(String authHeader) {
		if (authHeader == null || !authHeader.startsWith("Bearer ")) {
			throw new IllegalArgumentException("Invalid authorization header");
		}
		String token = authHeader.substring(7);
		return authService.validateSession(token);
	}

	private LoginRequestDTO toDTO(com.salva.project.backend.domain.LoginRequest request) {
		String code = accessCodeRepo.findLatestByLoginRequestId(request.getId())
			.map(ac -> ac.getCode())
			.orElse(null);

		return new LoginRequestDTO(
			request.getId(),
			request.getEmail(),
			request.getStatus().toString(),
			request.getRequestedAt(),
			request.getApprovedAt(),
			request.getApprovedBy(),
			code
		);
	}
}
