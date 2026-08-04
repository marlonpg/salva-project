package com.salva.project.backend.api;

import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.salva.project.backend.api.dto.AdminProductDTO;
import com.salva.project.backend.api.dto.AdminRoleDTO;
import com.salva.project.backend.api.dto.AdminRolePayload;
import com.salva.project.backend.domain.AdminProduct;
import com.salva.project.backend.domain.AdminRole;
import com.salva.project.backend.repository.AdminProductRepository;
import com.salva.project.backend.repository.AdminRoleRepository;

@Service
public class AdminRoleService {

	private final AdminRoleRepository roleRepo;
	private final AdminProductRepository productRepo;

	public AdminRoleService(
		AdminRoleRepository roleRepo,
		AdminProductRepository productRepo
	) {
		this.roleRepo = roleRepo;
		this.productRepo = productRepo;
	}

	public List<AdminRoleDTO> getAllRoles() {
		return roleRepo.findAll().stream()
			.map(this::toDTO)
			.collect(Collectors.toList());
	}

	public AdminRoleDTO getRoleById(Long id) {
		AdminRole role = roleRepo.findById(id)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Role not found"));
		return toDTO(role);
	}

	@Transactional
	public AdminRoleDTO createRole(AdminRolePayload payload) {
		AdminRole role = new AdminRole(payload.name(), payload.description());

		if (payload.productIds() != null && !payload.productIds().isEmpty()) {
			Set<AdminProduct> products = payload.productIds().stream()
				.map(id -> productRepo.findById(id)
					.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Product not found")))
				.collect(Collectors.toSet());
			role.setProducts(products);
		}

		AdminRole saved = roleRepo.save(role);
		return toDTO(saved);
	}

	@Transactional
	public AdminRoleDTO updateRole(Long id, AdminRolePayload payload) {
		AdminRole role = roleRepo.findById(id)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Role not found"));

		role.setName(payload.name());
		role.setDescription(payload.description());

		if (payload.productIds() != null) {
			Set<AdminProduct> products = payload.productIds().stream()
				.map(productId -> productRepo.findById(productId)
					.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Product not found")))
				.collect(Collectors.toSet());
			role.setProducts(products);
		}

		AdminRole updated = roleRepo.save(role);
		return toDTO(updated);
	}

	@Transactional
	public void deleteRole(Long id) {
		AdminRole role = roleRepo.findById(id)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Role not found"));
		roleRepo.delete(role);
	}

	private AdminRoleDTO toDTO(AdminRole role) {
		List<AdminProductDTO> productDTOs = role.getProducts().stream()
			.map(this::productToDTO)
			.collect(Collectors.toList());

		return new AdminRoleDTO(
			role.getId(),
			role.getName(),
			role.getDescription(),
			productDTOs,
			role.getCreatedAt(),
			role.getUpdatedAt()
		);
	}

	private AdminProductDTO productToDTO(AdminProduct product) {
		return new AdminProductDTO(
			product.getId(),
			product.getName(),
			product.getDescription(),
			product.getCreatedAt(),
			product.getUpdatedAt()
		);
	}

	public static AdminRoleDTO roleToDTO(AdminRole role) {
		List<AdminProductDTO> productDTOs = role.getProducts().stream()
			.map(p -> new AdminProductDTO(
				p.getId(),
				p.getName(),
				p.getDescription(),
				p.getCreatedAt(),
				p.getUpdatedAt()
			))
			.collect(Collectors.toList());

		return new AdminRoleDTO(
			role.getId(),
			role.getName(),
			role.getDescription(),
			productDTOs,
			role.getCreatedAt(),
			role.getUpdatedAt()
		);
	}
}
