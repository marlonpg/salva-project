package com.salva.project.backend.repository;

import org.springframework.data.jpa.repository.JpaRepository;

import com.salva.project.backend.domain.AdminPermission;

public interface AdminPermissionRepository extends JpaRepository<AdminPermission, Long> {
}
