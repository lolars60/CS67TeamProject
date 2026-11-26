package com.traininglogbook.training_logbook;

import java.time.LocalDate;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

// Stores one daily biometrics, habit, cross-training, and injury record per athlete per date
@Entity
@Table(
        name = "daily_logs",
        uniqueConstraints = @UniqueConstraint(columnNames = {"athlete_name", "log_date"})
)
public class DailyLog {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "athlete_name", nullable = false)
    private String athleteName;

    @Column(name = "log_date", nullable = false)
    private LocalDate logDate;

    @Column(length = 1000)
    private String dailyComment;

    private Double sleepHours;
    private boolean ptDone;
    private boolean coreDone;
    private boolean liftDone;
    private boolean crossTrainDone;
    private String crossTrainType = "None";
    private Double crossTrainMinutes = 0.0;
    private boolean crossTrain2Done;
    private String crossTrain2Type = "None";
    private Double crossTrain2Minutes = 0.0;
    private String injuryArea = "None";
    private String injurySide = "Bilateral";
    private Integer injuryPainLevel = 0;
    private String injuryAction = "Cleared";

    @Column(length = 1000)
    private String injuryNotes;

    // Default constructor required by JPA
    public DailyLog() {
    }

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public String getAthleteName() {
        return athleteName;
    }

    public void setAthleteName(String athleteName) {
        this.athleteName = athleteName;
    }

    public LocalDate getLogDate() {
        return logDate;
    }

    public void setLogDate(LocalDate logDate) {
        this.logDate = logDate;
    }

    public String getDailyComment() {
        return dailyComment;
    }

    public void setDailyComment(String dailyComment) {
        this.dailyComment = dailyComment;
    }

    public Double getSleepHours() {
        return sleepHours;
    }

    public void setSleepHours(Double sleepHours) {
        this.sleepHours = sleepHours;
    }

    public boolean isPtDone() {
        return ptDone;
    }

    public void setPtDone(boolean ptDone) {
        this.ptDone = ptDone;
    }

    public boolean isCoreDone() {
        return coreDone;
    }

    public void setCoreDone(boolean coreDone) {
        this.coreDone = coreDone;
    }

    public boolean isLiftDone() {
        return liftDone;
    }

    public void setLiftDone(boolean liftDone) {
        this.liftDone = liftDone;
    }

    public boolean isCrossTrainDone() {
        return crossTrainDone;
    }

    public void setCrossTrainDone(boolean crossTrainDone) {
        this.crossTrainDone = crossTrainDone;
    }

    public String getCrossTrainType() {
        return crossTrainType;
    }

    public void setCrossTrainType(String crossTrainType) {
        this.crossTrainType = crossTrainType;
    }

    public Double getCrossTrainMinutes() {
        return crossTrainMinutes;
    }

    public void setCrossTrainMinutes(Double crossTrainMinutes) {
        this.crossTrainMinutes = crossTrainMinutes;
    }

    public boolean isCrossTrain2Done() {
        return crossTrain2Done;
    }

    public void setCrossTrain2Done(boolean crossTrain2Done) {
        this.crossTrain2Done = crossTrain2Done;
    }

    public String getCrossTrain2Type() {
        return crossTrain2Type;
    }

    public void setCrossTrain2Type(String crossTrain2Type) {
        this.crossTrain2Type = crossTrain2Type;
    }

    public Double getCrossTrain2Minutes() {
        return crossTrain2Minutes;
    }

    public void setCrossTrain2Minutes(Double crossTrain2Minutes) {
        this.crossTrain2Minutes = crossTrain2Minutes;
    }

    public String getInjuryArea() {
        return injuryArea;
    }

    public void setInjuryArea(String injuryArea) {
        this.injuryArea = injuryArea;
    }

    public String getInjurySide() {
        return injurySide;
    }

    public void setInjurySide(String injurySide) {
        this.injurySide = injurySide;
    }

    public Integer getInjuryPainLevel() {
        return injuryPainLevel;
    }

    public void setInjuryPainLevel(Integer injuryPainLevel) {
        this.injuryPainLevel = injuryPainLevel;
    }

    public String getInjuryAction() {
        return injuryAction;
    }

    public void setInjuryAction(String injuryAction) {
        this.injuryAction = injuryAction;
    }

    public String getInjuryNotes() {
        return injuryNotes;
    }

    public void setInjuryNotes(String injuryNotes) {
        this.injuryNotes = injuryNotes;
    }
}
