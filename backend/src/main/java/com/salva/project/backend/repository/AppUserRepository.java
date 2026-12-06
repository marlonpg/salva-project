package com.salva.project.backend.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.salva.project.backend.domain.AppUser;

public interface AppUserRepository extends JpaRepository<AppUser, Long> {

	@Query("select u from AppUser u where lower(u.email) = lower(:email)")
	Optional<AppUser> findByEmailIgnoreCase(@Param("email") String email);

	@Query("select u from AppUser u order by lower(u.email)")
	List<AppUser> findAllOrdered();

	long countByRoleId(Long roleId);
}
