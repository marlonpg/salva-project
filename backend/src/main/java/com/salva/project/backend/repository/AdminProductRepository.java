package com.salva.project.backend.repository;

import org.springframework.data.jpa.repository.JpaRepository;

import com.salva.project.backend.domain.AdminProduct;

public interface AdminProductRepository extends JpaRepository<AdminProduct, Long> {
}
