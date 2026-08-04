package com.salva.project.backend.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import com.salva.project.backend.domain.AdminUserRole;
import com.salva.project.backend.domain.AdminUser;
import com.salva.project.backend.domain.AdminRole;

public interface AdminUserRoleRepository extends JpaRepository<AdminUserRole, Long> {
	List<AdminUserRole> findByUser(AdminUser user);
	List<AdminUserRole> findByRole(AdminRole role);
	void deleteByUserAndRole(AdminUser user, AdminRole role);
}
