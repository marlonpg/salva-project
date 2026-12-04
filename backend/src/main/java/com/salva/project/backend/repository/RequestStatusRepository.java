package com.salva.project.backend.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

import com.salva.project.backend.domain.RequestStatus;

public interface RequestStatusRepository extends JpaRepository<RequestStatus, Long> {
	List<RequestStatus> findAllByOrderBySortOrderAscIdAsc();

	Optional<RequestStatus> findByCode(String code);

	boolean existsByCode(String code);
}
