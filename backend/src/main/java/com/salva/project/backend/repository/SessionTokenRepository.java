package com.salva.project.backend.repository;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.salva.project.backend.domain.SessionToken;

public interface SessionTokenRepository extends JpaRepository<SessionToken, Long> {
	Optional<SessionToken> findByJwtToken(String jwtToken);

	/** Logs a user out everywhere (used when their access is deactivated). */
	@Modifying
	@Query("delete from SessionToken s where lower(s.email) = lower(:email)")
	int deleteAllForEmail(@Param("email") String email);
}
