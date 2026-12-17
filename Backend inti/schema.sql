CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE application_settings (
	id SERIAL NOT NULL, 
	config JSON NOT NULL, 
	created_at FLOAT, 
	updated_at FLOAT, 
	PRIMARY KEY (id)
);
CREATE INDEX ix_application_settings_created_at ON application_settings (created_at);
CREATE TABLE roles (
	id SERIAL NOT NULL, 
	name VARCHAR, 
	created_at FLOAT, 
	updated_at FLOAT, 
	PRIMARY KEY (id), 
	UNIQUE (name)
);
CREATE INDEX ix_roles_created_at ON roles (created_at);
CREATE TABLE services (
	id SERIAL NOT NULL, 
	name VARCHAR, 
	url VARCHAR, 
	dependencies VARCHAR NOT NULL, 
	created_at FLOAT, 
	updated_at FLOAT, 
	PRIMARY KEY (id), 
	UNIQUE (name)
);
CREATE INDEX ix_services_created_at ON services (created_at);
CREATE TABLE users (
	id SERIAL NOT NULL, 
	name VARCHAR NOT NULL, 
	email VARCHAR, 
	password VARCHAR NOT NULL, 
	session VARCHAR, 
	theme VARCHAR, 
	notify INTEGER, 
	created_at FLOAT, 
	updated_at FLOAT, 
	PRIMARY KEY (id), 
	UNIQUE (email)
);
CREATE INDEX ix_users_created_at ON users (created_at);
CREATE TABLE audit_logs (
	id SERIAL NOT NULL, 
	actor INTEGER NOT NULL, 
	action VARCHAR NOT NULL, 
	created_at FLOAT, 
	updated_at FLOAT, 
	PRIMARY KEY (id), 
	FOREIGN KEY(actor) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX ix_audit_logs_actor ON audit_logs (actor);
CREATE INDEX ix_audit_logs_created_at ON audit_logs (created_at);
CREATE TABLE incidents (
	id SERIAL NOT NULL, 
	title VARCHAR NOT NULL, 
	description VARCHAR NOT NULL, 
	service INTEGER NOT NULL, 
	owner INTEGER, 
	severity VARCHAR NOT NULL, 
	status VARCHAR NOT NULL, 
	signature VARCHAR, 
	started FLOAT, 
	resolved FLOAT, 
	demo INTEGER, 
	created_at FLOAT, 
	updated_at FLOAT, 
	PRIMARY KEY (id), 
	FOREIGN KEY(service) REFERENCES services (id) ON DELETE CASCADE, 
	FOREIGN KEY(owner) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX ix_incidents_created_at ON incidents (created_at);
CREATE INDEX ix_incidents_owner ON incidents (owner);
CREATE INDEX ix_incidents_service ON incidents (service);
CREATE INDEX ix_incidents_signature ON incidents (signature);
CREATE INDEX ix_incidents_status ON incidents (status);
CREATE INDEX ix_incidents_title ON incidents (title);
CREATE TABLE knowledge_articles (
	id SERIAL NOT NULL, 
	title VARCHAR NOT NULL, 
	body VARCHAR NOT NULL, 
	kind VARCHAR NOT NULL, 
	status VARCHAR NOT NULL, 
	author INTEGER NOT NULL, 
	created_at FLOAT, 
	updated_at FLOAT, 
	PRIMARY KEY (id), 
	FOREIGN KEY(author) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX ix_knowledge_articles_author ON knowledge_articles (author);
CREATE INDEX ix_knowledge_articles_created_at ON knowledge_articles (created_at);
CREATE TABLE risk_alerts (
	id SERIAL NOT NULL, 
	service INTEGER NOT NULL, 
	pattern VARCHAR NOT NULL, 
	evidence VARCHAR NOT NULL, 
	action VARCHAR NOT NULL, 
	created_at FLOAT, 
	updated_at FLOAT, 
	PRIMARY KEY (id), 
	FOREIGN KEY(service) REFERENCES services (id) ON DELETE CASCADE
);
CREATE INDEX ix_risk_alerts_created_at ON risk_alerts (created_at);
CREATE INDEX ix_risk_alerts_service ON risk_alerts (service);
CREATE TABLE service_metrics (
	id SERIAL NOT NULL, 
	service INTEGER NOT NULL, 
	latency FLOAT NOT NULL, 
	errors FLOAT NOT NULL, 
	cpu FLOAT, 
	memory FLOAT, 
	status VARCHAR NOT NULL, 
	created_at FLOAT, 
	updated_at FLOAT, 
	PRIMARY KEY (id), 
	FOREIGN KEY(service) REFERENCES services (id) ON DELETE CASCADE
);
CREATE INDEX ix_service_metrics_created_at ON service_metrics (created_at);
CREATE INDEX ix_service_metrics_service ON service_metrics (service);
CREATE TABLE user_roles (
	id SERIAL NOT NULL, 
	"user" INTEGER, 
	role INTEGER NOT NULL, 
	created_at FLOAT, 
	updated_at FLOAT, 
	PRIMARY KEY (id), 
	UNIQUE ("user"), 
	FOREIGN KEY("user") REFERENCES users (id), 
	FOREIGN KEY(role) REFERENCES roles (id) ON DELETE CASCADE
);
CREATE INDEX ix_user_roles_created_at ON user_roles (created_at);
CREATE INDEX ix_user_roles_role ON user_roles (role);
CREATE TABLE ai_analyses (
	id SERIAL NOT NULL, 
	incident INTEGER NOT NULL, 
	source VARCHAR NOT NULL, 
	result JSON NOT NULL, 
	created_at FLOAT, 
	updated_at FLOAT, 
	PRIMARY KEY (id), 
	FOREIGN KEY(incident) REFERENCES incidents (id) ON DELETE CASCADE
);
CREATE INDEX ix_ai_analyses_created_at ON ai_analyses (created_at);
CREATE INDEX ix_ai_analyses_incident ON ai_analyses (incident);
CREATE TABLE health_checks (
	id SERIAL NOT NULL, 
	metric INTEGER NOT NULL, 
	result VARCHAR NOT NULL, 
	created_at FLOAT, 
	updated_at FLOAT, 
	PRIMARY KEY (id), 
	FOREIGN KEY(metric) REFERENCES service_metrics (id) ON DELETE CASCADE
);
CREATE INDEX ix_health_checks_created_at ON health_checks (created_at);
CREATE INDEX ix_health_checks_metric ON health_checks (metric);
CREATE TABLE incident_assignments (
	id SERIAL NOT NULL, 
	incident INTEGER NOT NULL, 
	owner INTEGER, 
	created_at FLOAT, 
	updated_at FLOAT, 
	PRIMARY KEY (id), 
	FOREIGN KEY(incident) REFERENCES incidents (id) ON DELETE CASCADE, 
	FOREIGN KEY(owner) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX ix_incident_assignments_created_at ON incident_assignments (created_at);
CREATE INDEX ix_incident_assignments_incident ON incident_assignments (incident);
CREATE INDEX ix_incident_assignments_owner ON incident_assignments (owner);
CREATE TABLE incident_embeddings (
	id SERIAL NOT NULL, 
	incident INTEGER NOT NULL, 
	vector VECTOR(256) NOT NULL, 
	created_at FLOAT, 
	updated_at FLOAT, 
	PRIMARY KEY (id), 
	FOREIGN KEY(incident) REFERENCES incidents (id) ON DELETE CASCADE
);
CREATE INDEX ix_incident_embeddings_created_at ON incident_embeddings (created_at);
CREATE INDEX ix_incident_embeddings_incident ON incident_embeddings (incident);
CREATE TABLE incident_events (
	id SERIAL NOT NULL, 
	incident INTEGER NOT NULL, 
	message VARCHAR NOT NULL, 
	created_at FLOAT, 
	updated_at FLOAT, 
	PRIMARY KEY (id), 
	FOREIGN KEY(incident) REFERENCES incidents (id) ON DELETE CASCADE
);
CREATE INDEX ix_incident_events_created_at ON incident_events (created_at);
CREATE INDEX ix_incident_events_incident ON incident_events (incident);
CREATE TABLE incident_logs (
	id SERIAL NOT NULL, 
	incident INTEGER NOT NULL, 
	body VARCHAR NOT NULL, 
	created_at FLOAT, 
	updated_at FLOAT, 
	PRIMARY KEY (id), 
	FOREIGN KEY(incident) REFERENCES incidents (id) ON DELETE CASCADE
);
CREATE INDEX ix_incident_logs_created_at ON incident_logs (created_at);
CREATE INDEX ix_incident_logs_incident ON incident_logs (incident);
CREATE TABLE notifications (
	id SERIAL NOT NULL, 
	incident INTEGER NOT NULL, 
	message VARCHAR NOT NULL, 
	created_at FLOAT, 
	updated_at FLOAT, 
	PRIMARY KEY (id), 
	FOREIGN KEY(incident) REFERENCES incidents (id) ON DELETE CASCADE
);
CREATE INDEX ix_notifications_created_at ON notifications (created_at);
CREATE INDEX ix_notifications_incident ON notifications (incident);
CREATE TABLE postmortems (
	id SERIAL NOT NULL, 
	incident INTEGER NOT NULL, 
	cause VARCHAR NOT NULL, 
	fix VARCHAR NOT NULL, 
	body VARCHAR NOT NULL, 
	duration FLOAT NOT NULL, 
	created_at FLOAT, 
	updated_at FLOAT, 
	PRIMARY KEY (id), 
	FOREIGN KEY(incident) REFERENCES incidents (id) ON DELETE CASCADE
);
CREATE INDEX ix_postmortems_created_at ON postmortems (created_at);
CREATE INDEX ix_postmortems_incident ON postmortems (incident);
CREATE TABLE remediation_recommendations (
	id SERIAL NOT NULL, 
	incident INTEGER NOT NULL, 
	analysis INTEGER NOT NULL, 
	data JSON NOT NULL, 
	created_at FLOAT, 
	updated_at FLOAT, 
	PRIMARY KEY (id), 
	FOREIGN KEY(incident) REFERENCES incidents (id) ON DELETE CASCADE, 
	FOREIGN KEY(analysis) REFERENCES ai_analyses (id) ON DELETE CASCADE
);
CREATE INDEX ix_remediation_recommendations_analysis ON remediation_recommendations (analysis);
CREATE INDEX ix_remediation_recommendations_created_at ON remediation_recommendations (created_at);
CREATE INDEX ix_remediation_recommendations_incident ON remediation_recommendations (incident);
CREATE TABLE root_cause_hypotheses (
	id SERIAL NOT NULL, 
	incident INTEGER NOT NULL, 
	analysis INTEGER NOT NULL, 
	cause VARCHAR NOT NULL, 
	created_at FLOAT, 
	updated_at FLOAT, 
	PRIMARY KEY (id), 
	FOREIGN KEY(incident) REFERENCES incidents (id) ON DELETE CASCADE, 
	FOREIGN KEY(analysis) REFERENCES ai_analyses (id) ON DELETE CASCADE
);
CREATE INDEX ix_root_cause_hypotheses_analysis ON root_cause_hypotheses (analysis);
CREATE INDEX ix_root_cause_hypotheses_created_at ON root_cause_hypotheses (created_at);
CREATE INDEX ix_root_cause_hypotheses_incident ON root_cause_hypotheses (incident);
CREATE TABLE recommendation_feedback (
	id SERIAL NOT NULL, 
	incident INTEGER NOT NULL, 
	recommendation INTEGER NOT NULL, 
	actor INTEGER NOT NULL, 
	rating VARCHAR NOT NULL, 
	created_at FLOAT, 
	updated_at FLOAT, 
	PRIMARY KEY (id), 
	FOREIGN KEY(incident) REFERENCES incidents (id) ON DELETE CASCADE, 
	FOREIGN KEY(recommendation) REFERENCES remediation_recommendations (id) ON DELETE CASCADE, 
	FOREIGN KEY(actor) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX ix_recommendation_feedback_actor ON recommendation_feedback (actor);
CREATE INDEX ix_recommendation_feedback_created_at ON recommendation_feedback (created_at);
CREATE INDEX ix_recommendation_feedback_incident ON recommendation_feedback (incident);
CREATE INDEX ix_recommendation_feedback_recommendation ON recommendation_feedback (recommendation);
CREATE TABLE remediation_actions (
	id SERIAL NOT NULL, 
	incident INTEGER NOT NULL, 
	recommendation INTEGER NOT NULL, 
	actor INTEGER NOT NULL, 
	outcome VARCHAR NOT NULL, 
	created_at FLOAT, 
	updated_at FLOAT, 
	PRIMARY KEY (id), 
	FOREIGN KEY(incident) REFERENCES incidents (id) ON DELETE CASCADE, 
	FOREIGN KEY(recommendation) REFERENCES remediation_recommendations (id) ON DELETE CASCADE, 
	FOREIGN KEY(actor) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX ix_remediation_actions_actor ON remediation_actions (actor);
CREATE INDEX ix_remediation_actions_created_at ON remediation_actions (created_at);
CREATE INDEX ix_remediation_actions_incident ON remediation_actions (incident);
CREATE INDEX ix_remediation_actions_recommendation ON remediation_actions (recommendation);
