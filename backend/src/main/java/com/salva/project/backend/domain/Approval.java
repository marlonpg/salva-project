package com.salva.project.backend.domain;

/**
 * Where a transport a client asked for stands. Transports created by the team have none (null):
 * they are simply scheduled. Only those without one count as real transports (lists, Painel).
 */
public enum Approval {
	/** A client asked for it; the team has not answered yet. */
	PENDING,
	/** The team said no; the client still sees it on their Agenda with the reason. */
	REJECTED
}
