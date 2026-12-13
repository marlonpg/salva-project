package com.salva.project.backend.repository;

import org.springframework.data.jpa.repository.JpaRepository;

import com.salva.project.backend.domain.Routine;

public interface RoutineRepository extends JpaRepository<Routine, Routine.Code> {
}
