package com.salva.project.backend.api;

import java.util.List;
import java.util.stream.Collectors;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.salva.project.backend.api.dto.AdminProductDTO;
import com.salva.project.backend.api.dto.AdminProductPayload;
import com.salva.project.backend.domain.AdminProduct;
import com.salva.project.backend.repository.AdminProductRepository;

@Service
public class AdminProductService {

	private final AdminProductRepository productRepo;

	public AdminProductService(AdminProductRepository productRepo) {
		this.productRepo = productRepo;
	}

	public List<AdminProductDTO> getAllProducts() {
		return productRepo.findAll().stream()
			.map(this::toDTO)
			.collect(Collectors.toList());
	}

	public AdminProductDTO getProductById(Long id) {
		AdminProduct product = productRepo.findById(id)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Product not found"));
		return toDTO(product);
	}

	@Transactional
	public AdminProductDTO createProduct(AdminProductPayload payload) {
		AdminProduct product = new AdminProduct(payload.name(), payload.description());
		AdminProduct saved = productRepo.save(product);
		return toDTO(saved);
	}

	@Transactional
	public AdminProductDTO updateProduct(Long id, AdminProductPayload payload) {
		AdminProduct product = productRepo.findById(id)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Product not found"));

		product.setName(payload.name());
		product.setDescription(payload.description());

		AdminProduct updated = productRepo.save(product);
		return toDTO(updated);
	}

	@Transactional
	public void deleteProduct(Long id) {
		AdminProduct product = productRepo.findById(id)
			.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Product not found"));
		productRepo.delete(product);
	}

	private AdminProductDTO toDTO(AdminProduct product) {
		return new AdminProductDTO(
			product.getId(),
			product.getName(),
			product.getDescription(),
			product.getCreatedAt(),
			product.getUpdatedAt()
		);
	}
}
