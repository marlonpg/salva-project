package com.salva.project.backend.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.salva.project.backend.domain.AppRole;

public interface AppRoleRepository extends JpaRepository<AppRole, Long> {

	@Query("select r from AppRole r order by r.systemRole desc, lower(r.name)")
	List<AppRole> findAllOrdered();

	@Query("select r from AppRole r where lower(r.name) = lower(:name)")
	Optional<AppRole> findByNameIgnoreCase(@Param("name") String name);

	Optional<AppRole> findFirstByDefaultRoleTrue();

	Optional<AppRole> findFirstBySystemRoleTrue();
}
