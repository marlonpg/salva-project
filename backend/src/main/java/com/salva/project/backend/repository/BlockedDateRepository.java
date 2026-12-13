package com.salva.project.backend.repository;

import java.time.LocalDate;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import com.salva.project.backend.domain.BlockedDate;

public interface BlockedDateRepository extends JpaRepository<BlockedDate, LocalDate> {

	List<BlockedDate> findByDayBetweenOrderByDay(LocalDate from, LocalDate to);
}
